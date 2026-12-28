import { createHash, randomBytes } from 'node:crypto';
import { readSetupCode } from '@ruby/business-rules';
import type { RestoredDevice, SetupResponse } from '@ruby/contracts';
import {
  readDevice,
  readEncryptedLogin,
  readPreviousDevices,
  readUsedSeries,
  saveNumberSeries,
  saveOwnLogin,
  saveRegistered,
  type SqliteDatabase,
} from '@ruby/desktop-database';
import { sendReplacement, sendSetup, type CloudAnswer } from '../../cloud/cloudClient.ts';
import type { SecretKeeper } from '../../security/secretKeeper.ts';
import type { SyncResult } from '../../sync/syncOnce.ts';
import { chooseSeries } from '../backup/restoreBackup.ts';

const sha256 = (text: string): string => createHash('sha256').update(text).digest('hex');
const codeNeeded: SyncResult = { kind: 'refused', code: 'setupCodeNeeded', retryAfterSeconds: 0 };

type Send = (restored: RestoredDevice, signal: AbortSignal) => Promise<CloudAnswer<SetupResponse>>;

/**
 * Makes the new ID of a restored PC known to the cloud. The old login proves which device it was. Windows
 * gives it back only on the same PC, so another PC needs a setup code from a manager.
 */
export async function registerRestored(
  database: SqliteDatabase,
  keeper: SecretKeeper,
  address: string,
  signal: AbortSignal,
): Promise<SyncResult> {
  for (const { encryptedLogin } of readPreviousDevices(database)) {
    if (!encryptedLogin) continue;
    const oldLogin = await readLogin(keeper, encryptedLogin);
    if (oldLogin === null) continue;
    const answer = await register(database, keeper, signal, (restored) =>
      sendReplacement(address, oldLogin, restored, signal),
    );
    if (answer.kind !== 'refused' || !isLoginRefused(answer.code)) return answer;
  }
  return codeNeeded;
}

/** The same with a setup code, which works on any PC. */
export async function registerWithCode(
  database: SqliteDatabase,
  keeper: SecretKeeper,
  address: string,
  typedCode: string,
  signal: AbortSignal,
): Promise<SyncResult> {
  const code = readSetupCode(typedCode);
  return register(database, keeper, signal, ({ credentialHash, ...restored }) =>
    sendSetup(address, { code, credentialHash, restored }, signal),
  );
}

const isLoginRefused = (code: string): boolean =>
  ['deviceLoginInvalid', 'deviceBlocked', 'deviceReplaced'].includes(code);

async function readLogin(keeper: SecretKeeper, encryptedLogin: Uint8Array): Promise<string | null> {
  try {
    return await keeper.decrypt(encryptedLogin);
  } catch {
    // Encrypted on another PC or by another Windows user. A setup code is the way on.
    return null;
  }
}

/** The new login is saved before it is sent, so a lost answer cannot make a second device. */
export async function prepareOwnLogin(database: SqliteDatabase, keeper: SecretKeeper): Promise<string> {
  const saved = readEncryptedLogin(database);
  if (saved) return keeper.decrypt(saved);
  const login = randomBytes(32).toString('base64url');
  saveOwnLogin(database, await keeper.encrypt(login));
  return login;
}

/** Sends the ID that this PC chose itself. `save` keeps the answer. */
export async function register(
  database: SqliteDatabase,
  keeper: SecretKeeper,
  signal: AbortSignal,
  send: Send,
  save: (answer: SetupResponse) => void = () => saveRegistered(database, true),
): Promise<SyncResult> {
  const credentialHash = sha256(await prepareOwnLogin(database, keeper));
  for (let tries = 1; ; tries += 1) {
    const { deviceId, numberSeries } = readDevice(database);
    const previous = readPreviousDevices(database).map((old) => ({
      deviceId: old.deviceId,
      numberSeries: old.numberSeries,
    }));
    const answer = await send({ deviceId, numberSeries, credentialHash, previous }, signal);
    if (answer.kind === 'ok') {
      save(answer.body);
      return { kind: 'upToDate' };
    }
    if (answer.kind === 'refused' && answer.code === 'numberSeriesTaken' && tries < 5) {
      // Rare: another device has this series. Orders already sold with it go to Needs review in the cloud.
      saveNumberSeries(database, chooseSeries([...readUsedSeries(database), numberSeries]));
      continue;
    }
    const code = answer.kind === 'refused' ? answer.code : answer.reason;
    return { kind: answer.kind, code, retryAfterSeconds: answer.retryAfterSeconds };
  }
}
