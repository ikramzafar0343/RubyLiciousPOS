import SqliteDriver from 'better-sqlite3';
import { DatabaseError } from '../connection/databaseError.ts';
import { readMigrations } from '../migrations/runMigrations.ts';

/** Copies a database that may be in use, with SQLite's own backup function (SQL-26). */
export async function copyDatabase(source: string, target: string): Promise<void> {
  const database = new SqliteDriver(source, { readonly: true, fileMustExist: true });
  try {
    // All pages in one step. In small steps, every new sale would make the copy start again.
    await database.backup(target, { progress: () => 0x7fff_ffff });
  } finally {
    database.close();
  }
}

/** Opens a copy and checks all of it. The first check does not find broken links, so both are needed (SQL-23). */
export function checkDatabaseFile(path: string): void {
  const database = new SqliteDriver(path, { fileMustExist: true });
  try {
    // One plain file, without the two helper files of a database in use.
    database.pragma('journal_mode = DELETE');
    if (database.pragma('integrity_check', { simple: true }) !== 'ok') {
      throw new DatabaseError('databaseDamaged', 'The copy is damaged');
    }
    if (database.prepare('PRAGMA foreign_key_check').get() !== undefined) {
      throw new DatabaseError('foreignKeyBroken', 'The copy has a broken link between records');
    }
  } finally {
    database.close();
  }
}

/** True when opening this database would change its tables, so a backup must be made first (ELE-25). */
export function needsMigration(path: string): boolean {
  const database = new SqliteDriver(path, { readonly: true, fileMustExist: true });
  try {
    const hasTable = database.prepare("SELECT 1 FROM sqlite_master WHERE name = 'schema_migrations'").get();
    if (hasTable === undefined) return false;
    const applied = database.prepare('SELECT max(number) FROM schema_migrations').pluck().get() as number | null;
    return applied !== null && applied < readMigrations().length;
  } finally {
    database.close();
  }
}

/** The file itself cannot be read. Any other fault, such as a newer version, is not fixed by a backup. */
export function isDamaged(error: unknown): boolean {
  const code = error instanceof Error && 'code' in error ? String(error.code) : '';
  return code.startsWith('SQLITE_CORRUPT') || code === 'SQLITE_NOTADB' || code === 'databaseDamaged';
}
