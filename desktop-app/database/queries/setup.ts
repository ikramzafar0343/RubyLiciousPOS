import type { SetupResponse } from '@ruby/contracts';
import { DatabaseError } from '../connection/databaseError.ts';
import type { SqliteDatabase } from '../connection/sqliteDatabase.ts';
import { inTransaction } from '../connection/transaction.ts';
import { readCloudAddress, saveCloudAddress } from './settings.ts';

export interface PendingSetup {
  readonly codeHash: string;
  readonly encryptedLogin: Uint8Array;
}

export function isDeviceSetUp(database: SqliteDatabase): boolean {
  return database.prepare('SELECT 1 FROM device').get() !== undefined;
}

/** True for a PC that works without a cloud until somebody connects one. */
export function isAlone(database: SqliteDatabase): boolean {
  return isDeviceSetUp(database) && readCloudAddress(database) === null;
}

export function readPendingSetup(database: SqliteDatabase): PendingSetup | undefined {
  return database
    .prepare('SELECT code_hash AS codeHash, encrypted_login AS encryptedLogin FROM pending_setup')
    .get() as PendingSetup | undefined;
}

export function savePendingSetup(database: SqliteDatabase, setup: PendingSetup): void {
  database
    .prepare(
      `INSERT INTO pending_setup (only_row, code_hash, encrypted_login) VALUES (1, ?, ?)
              ON CONFLICT (only_row) DO UPDATE SET code_hash = excluded.code_hash,
                encrypted_login = excluded.encrypted_login`,
    )
    .run(setup.codeHash, setup.encryptedLogin);
}

/** Fails if this PC already is a device, so an identity is never replaced by mistake. */
export function finishSetup(database: SqliteDatabase, answer: SetupResponse, encryptedLogin: Uint8Array): void {
  inTransaction(database, () => {
    database
      .prepare(
        `INSERT INTO device (only_row, device_id, number_series, day_end_minutes, restaurant_name, encrypted_login)
                VALUES (1, ?, ?, ?, ?, ?)`,
      )
      .run(answer.deviceId, answer.numberSeries, answer.dayEndMinutes, answer.restaurantName, encryptedLogin);
    database.exec('DELETE FROM pending_setup');
  });
}

/** This PC sells without a cloud. It is connected later with `saveConnection`. */
export function startAlone(
  database: SqliteDatabase,
  start: Pick<SetupResponse, 'deviceId' | 'numberSeries' | 'dayEndMinutes' | 'restaurantName'>,
): void {
  inTransaction(database, () => {
    database
      .prepare(
        `INSERT INTO device (only_row, device_id, number_series, day_end_minutes, restaurant_name, is_registered)
                VALUES (1, ?, ?, ?, ?, 0)`,
      )
      .run(start.deviceId, start.numberSeries, start.dayEndMinutes, start.restaurantName);
    // An address that was typed before, without success.
    database.exec('UPDATE counter_settings SET cloud_address = NULL');
    database.exec('DELETE FROM pending_setup');
  });
}

/** The cloud now knows a PC that started alone. Its name and the end of its day come from the cloud. */
export function saveConnection(database: SqliteDatabase, address: string, answer: SetupResponse): void {
  inTransaction(database, () => {
    database
      .prepare('UPDATE device SET is_registered = 1, restaurant_name = ?, day_end_minutes = ?')
      .run(answer.restaurantName, answer.dayEndMinutes);
    saveCloudAddress(database, address);
  });
}

/** Null right after a backup was put back, until the PC makes a new login. */
export function readEncryptedLogin(database: SqliteDatabase): Uint8Array | null {
  const row = database.prepare('SELECT encrypted_login AS login FROM device').get() as
    { login: Uint8Array | null } | undefined;
  if (!row) throw new DatabaseError('deviceNotSetUp', 'This PC has not been set up yet');
  return row.login;
}
