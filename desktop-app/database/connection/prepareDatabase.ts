import { runMigrations } from '../migrations/runMigrations.ts';
import { DatabaseError } from './databaseError.ts';
import type { SqliteDatabase } from './sqliteDatabase.ts';

const oldestSafeVersion = [3, 51, 3] as const;

/** Sets safe saving, proves each setting is on, then updates the tables. Call once after opening. */
export function prepareDatabase(database: SqliteDatabase): void {
  requireSafeVersion(database);
  database.exec('PRAGMA journal_mode = WAL');
  database.exec('PRAGMA synchronous = FULL');
  database.exec('PRAGMA foreign_keys = ON');
  database.exec('PRAGMA busy_timeout = 5000');

  requireSetting(database, 'journal_mode', 'wal');
  requireSetting(database, 'synchronous', 2);
  requireSetting(database, 'foreign_keys', 1);
  requireSetting(database, 'busy_timeout', 5000);

  runMigrations(database);
}

function requireSetting(database: SqliteDatabase, name: string, expected: string | number): void {
  const row = database.prepare(`PRAGMA ${name}`).get() as Record<string, unknown>;
  const actual = Object.values(row)[0];
  if (actual !== expected) {
    throw new DatabaseError('settingNotApplied', `SQLite ${name} is ${String(actual)}, expected ${expected}`);
  }
}

function requireSafeVersion(database: SqliteDatabase): void {
  const { version } = database.prepare('SELECT sqlite_version() AS version').get() as { version: string };
  const parts = version.split('.').map(Number);
  for (const [index, minimum] of oldestSafeVersion.entries()) {
    const part = parts[index] ?? 0;
    if (part > minimum) return;
    if (part < minimum) {
      throw new DatabaseError('sqliteTooOld', `SQLite ${version} is older than ${oldestSafeVersion.join('.')}`);
    }
  }
}
