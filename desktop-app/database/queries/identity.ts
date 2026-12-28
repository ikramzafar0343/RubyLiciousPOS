import type { SqliteDatabase } from '../connection/sqliteDatabase.ts';

export interface PreviousDevice {
  readonly deviceId: string;
  readonly numberSeries: string;
  readonly encryptedLogin: Uint8Array | null;
}

/** The IDs this PC had before, the newest first. */
export function readPreviousDevices(database: SqliteDatabase): PreviousDevice[] {
  return database
    .prepare(
      `SELECT device_id AS deviceId, number_series AS numberSeries, encrypted_login AS encryptedLogin
       FROM previous_devices ORDER BY replaced_at DESC, rowid DESC LIMIT 50`,
    )
    .all() as PreviousDevice[];
}

/** Every series this PC ever used, so that a new one cannot repeat an old order number. */
export function readUsedSeries(database: SqliteDatabase): string[] {
  const rows = database
    .prepare(
      `SELECT number_series AS series FROM device UNION SELECT number_series FROM previous_devices
       UNION SELECT number_series FROM order_counters`,
    )
    .all() as Array<{ series: string }>;
  return rows.map(({ series }) => series);
}

/** Keeps the present ID as a previous one and starts again with a new ID and entry number 1. */
export function replaceIdentity(
  database: SqliteDatabase,
  next: { readonly deviceId: string; readonly numberSeries: string; readonly replacedAt: string },
): void {
  database
    .prepare(
      `INSERT INTO previous_devices (device_id, number_series, encrypted_login, replaced_at)
       SELECT device_id, number_series, CASE WHEN is_registered = 1 THEN encrypted_login END, ? FROM device`,
    )
    .run(next.replacedAt);
  database
    .prepare(
      `UPDATE device SET device_id = ?, number_series = ?, last_sync_sequence = 0, encrypted_login = NULL,
         is_registered = 0`,
    )
    .run(next.deviceId, next.numberSeries);
}

export function isRegistered(database: SqliteDatabase): boolean {
  const row = database.prepare('SELECT is_registered AS value FROM device').get() as { value: number } | undefined;
  return row?.value === 1;
}

export function saveRegistered(database: SqliteDatabase, isKnown: boolean): void {
  database.prepare('UPDATE device SET is_registered = ?').run(isKnown ? 1 : 0);
}

export function saveOwnLogin(database: SqliteDatabase, encryptedLogin: Uint8Array): void {
  database.prepare('UPDATE device SET encrypted_login = ?').run(encryptedLogin);
}

export function saveNumberSeries(database: SqliteDatabase, numberSeries: string): void {
  database.prepare('UPDATE device SET number_series = ?').run(numberSeries);
}

/** Work that was waiting when the backup was made may have been finished since, so nothing starts by itself. */
export function forgetUnfinishedWork(database: SqliteDatabase): void {
  database.exec('DELETE FROM unfinished_cart');
  // Nobody can still say if these papers came out, so nobody is asked.
  database.exec(
    `UPDATE print_jobs SET state = 'unknown', settled_at = created_at
     WHERE state IN ('queued', 'sending') OR settled_at IS NULL AND state IN ('failed', 'unknown')`,
  );
}

export interface BackupFacts {
  readonly restaurantName: string | null;
  readonly numberSeries: string;
  readonly orders: number;
  readonly lastOrderAt: string | null;
}

/** What a person needs to see to know that this is the right backup. */
export function readBackupFacts(database: SqliteDatabase): BackupFacts | undefined {
  return database
    .prepare(
      `SELECT restaurant_name AS restaurantName, number_series AS numberSeries,
              (SELECT count(*) FROM orders) AS orders, (SELECT max(created_at) FROM orders) AS lastOrderAt
       FROM device`,
    )
    .get() as BackupFacts | undefined;
}

export function readBackupFolder(database: SqliteDatabase): string | null {
  const row = database.prepare('SELECT backup_folder AS folder FROM counter_settings').get();
  return (row as { folder: string | null }).folder;
}

export function saveBackupFolder(database: SqliteDatabase, folder: string | null): void {
  database.prepare('UPDATE counter_settings SET backup_folder = ?').run(folder);
}
