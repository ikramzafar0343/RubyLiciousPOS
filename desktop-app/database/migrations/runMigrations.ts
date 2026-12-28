import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseError } from '../connection/databaseError.ts';
import type { SqliteDatabase } from '../connection/sqliteDatabase.ts';
import { inTransaction } from '../connection/transaction.ts';

interface Migration {
  readonly number: number;
  readonly name: string;
  readonly sql: string;
  readonly checksum: string;
}

export function runMigrations(database: SqliteDatabase, migrations: readonly Migration[] = readMigrations()): void {
  database.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    number INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    checksum TEXT NOT NULL,
    applied_at TEXT NOT NULL
  ) STRICT`);

  const applied = database
    .prepare('SELECT number, checksum FROM schema_migrations ORDER BY number LIMIT 1000')
    .all() as Array<{ number: number; checksum: string }>;

  for (const saved of applied) {
    const known = migrations.find((migration) => migration.number === saved.number);
    if (!known) throw new DatabaseError('databaseNewerThanApp', 'This database was made by a newer version of the app');
    if (known.checksum !== saved.checksum) {
      throw new DatabaseError('migrationChanged', `Migration ${known.name} was edited after it was used`);
    }
  }

  const lastApplied = applied.at(-1)?.number ?? 0;
  for (const migration of migrations.filter((entry) => entry.number > lastApplied)) {
    inTransaction(database, () => {
      database.exec(migration.sql);
      if (database.prepare('PRAGMA foreign_key_check').get() !== undefined) {
        throw new DatabaseError('foreignKeyBroken', `Migration ${migration.name} broke a link between records`);
      }
      database
        .prepare('INSERT INTO schema_migrations (number, name, checksum, applied_at) VALUES (?, ?, ?, ?)')
        .run(migration.number, migration.name, migration.checksum, new Date().toISOString());
    });
  }
}

export function readMigrations(folder: URL = new URL('./', import.meta.url)): Migration[] {
  const migrations = readdirSync(folder)
    .filter((file) => /^\d{4}_[a-z_]+\.sql$/.test(file))
    .sort()
    .map((file) => {
      const sql = readFileSync(new URL(file, folder), 'utf8').replaceAll('\r\n', '\n');
      return {
        number: Number(file.slice(0, 4)),
        name: file.slice(0, -4),
        sql,
        checksum: createHash('sha256').update(sql).digest('hex'),
      };
    });
  if (migrations.some((migration, index) => migration.number !== index + 1)) {
    throw new DatabaseError('migrationMissing', 'Migration numbers must be 1, 2, 3 with none missing');
  }
  return migrations;
}
