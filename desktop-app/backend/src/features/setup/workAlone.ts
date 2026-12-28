import { createUuidV7, readSetupCode, RuleError } from '@ruby/business-rules';
import {
  isAlone,
  isDeviceSetUp,
  readReceiptWords,
  readStaffMembers,
  readUsedSeries,
  saveConnection,
  startAlone,
  type SqliteDatabase,
} from '@ruby/desktop-database';
import { sendSetup } from '../../cloud/cloudClient.ts';
import type { SecretKeeper } from '../../security/secretKeeper.ts';
import type { SyncResult } from '../../sync/syncOnce.ts';
import { chooseSeries } from '../backup/restoreBackup.ts';
import { register } from './registerRestored.ts';

/** The business day ends at 04:00 until a cloud says something else. */
const dayEndMinutes = 4 * 60;

/** Starts selling on this PC without a cloud. Every change is kept and is sent when a cloud is connected. */
export function startWithoutCloud(database: SqliteDatabase, now: Date): void {
  if (isDeviceSetUp(database)) throw new RuleError('deviceAlreadySetUp', 'This PC has already been set up');
  startAlone(database, {
    deviceId: createUuidV7(now),
    numberSeries: chooseSeries(readUsedSeries(database)),
    dayEndMinutes,
    restaurantName: readReceiptWords(database).name,
  });
}

/**
 * Connects a PC that worked alone. Its people go with the setup code in one request, so the cloud has either
 * everything or nothing. After a lost answer the same step can be done again. The orders follow with the sync.
 */
export function connectLater(
  database: SqliteDatabase,
  keeper: SecretKeeper,
  address: string,
  typedCode: string,
  signal: AbortSignal,
): Promise<SyncResult> {
  if (!isAlone(database)) throw new RuleError('cloudConnected', 'This PC already has a cloud');
  const code = readSetupCode(typedCode);
  return register(
    database,
    keeper,
    signal,
    ({ credentialHash, ...restored }) =>
      sendSetup(address, { code, credentialHash, restored, staff: readStaffMembers(database) }, signal),
    (answer) => saveConnection(database, address, answer),
  );
}
