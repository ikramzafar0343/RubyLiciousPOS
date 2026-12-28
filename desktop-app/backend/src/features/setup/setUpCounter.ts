import { createHash, randomBytes } from 'node:crypto';
import { readSetupCode, RuleError } from '@ruby/business-rules';
import {
  finishSetup,
  isDeviceSetUp,
  readPendingSetup,
  savePendingSetup,
  type SqliteDatabase,
} from '@ruby/desktop-database';
import { createCloudClient, sendSetup, type CloudClient } from '../../cloud/cloudClient.ts';
import type { SecretKeeper } from '../../security/secretKeeper.ts';
import { prepareOwnLogin } from './registerRestored.ts';

export type SetupResult =
  | { readonly kind: 'ready'; readonly restaurantName: string; readonly numberSeries: string }
  /** `unknown` means no answer arrived. Trying again with the same code is safe. */
  | { readonly kind: 'refused' | 'unknown'; readonly code: string; readonly retryAfterSeconds: number };

const sha256 = (text: string): string => createHash('sha256').update(text).digest('hex');

/**
 * Makes this PC a device of the restaurant with a one-time code. The PC makes its own 256-bit login and
 * sends only the hash. The login is saved, encrypted, before the request leaves.
 */
export async function setUpCounter(
  database: SqliteDatabase,
  keeper: SecretKeeper,
  address: string,
  typedCode: string,
  signal: AbortSignal,
): Promise<SetupResult> {
  // A double click must not make a second login that replaces the first one.
  if (running.has(database)) throw new RuleError('setupRunning', 'The setup is already running');
  running.add(database);
  try {
    return await sendCode(database, keeper, address, typedCode, signal);
  } finally {
    running.delete(database);
  }
}

const running = new WeakSet<SqliteDatabase>();

async function sendCode(
  database: SqliteDatabase,
  keeper: SecretKeeper,
  address: string,
  typedCode: string,
  signal: AbortSignal,
): Promise<SetupResult> {
  if (isDeviceSetUp(database)) throw new RuleError('deviceAlreadySetUp', 'This PC has already been set up');
  const code = readSetupCode(typedCode);
  const { login, encryptedLogin } = await prepareLogin(database, keeper, sha256(code));
  const answer = await sendSetup(address, { code, credentialHash: sha256(login) }, signal);
  if (answer.kind === 'ok') {
    finishSetup(database, answer.body, encryptedLogin);
    const { restaurantName, numberSeries } = answer.body;
    return { kind: 'ready', restaurantName, numberSeries };
  }
  const reason = answer.kind === 'refused' ? answer.code : answer.reason;
  return { kind: answer.kind, code: reason, retryAfterSeconds: answer.retryAfterSeconds };
}

async function prepareLogin(
  database: SqliteDatabase,
  keeper: SecretKeeper,
  codeHash: string,
): Promise<{ login: string; encryptedLogin: Uint8Array }> {
  const pending = readPendingSetup(database);
  if (pending?.codeHash === codeHash) {
    return { login: await keeper.decrypt(pending.encryptedLogin), encryptedLogin: pending.encryptedLogin };
  }
  const login = randomBytes(32).toString('base64url');
  const encryptedLogin = await keeper.encrypt(login);
  savePendingSetup(database, { codeHash, encryptedLogin });
  return { login, encryptedLogin };
}

/** The connection to the cloud for a PC that has been set up. */
export async function connectToCloud(
  database: SqliteDatabase,
  keeper: SecretKeeper,
  address: string,
): Promise<CloudClient> {
  return createCloudClient(address, await prepareOwnLogin(database, keeper));
}
