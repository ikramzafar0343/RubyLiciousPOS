import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import SqliteDriver from 'better-sqlite3';
import { afterEach, beforeEach, test } from 'vitest';
import { readMigrations, runMigrations } from '../migrations/runMigrations.ts';
import { prepareDatabase } from './prepareDatabase.ts';
import { inTransaction } from './transaction.ts';

let folder: string;
let database: SqliteDriver.Database;

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'ruby-pos-db-'));
  database = new SqliteDriver(join(folder, 'pos.db'));
});
afterEach(() => {
  database.close();
  rmSync(folder, { recursive: true });
});

const readValue = (sql: string): unknown => database.prepare(sql).pluck().get();

test('the database opens with safe settings and can be opened again', () => {
  prepareDatabase(database);
  prepareDatabase(database);
  assert.equal(readValue('PRAGMA synchronous'), 2);
  assert.equal(readValue('SELECT count(*) FROM schema_migrations'), readMigrations().length);
});

test('a database without WAL support is refused', () => {
  const inMemory = new SqliteDriver(':memory:');
  assert.throws(() => prepareDatabase(inMemory), { code: 'settingNotApplied' });
  inMemory.close();
});

test('an edited migration and a newer database are refused', () => {
  prepareDatabase(database);
  const [first] = readMigrations();
  assert.ok(first);
  assert.throws(() => runMigrations(database, [{ ...first, checksum: 'changed' }]), { code: 'migrationChanged' });
  assert.throws(() => runMigrations(database, []), { code: 'databaseNewerThanApp' });
});

test('a failed migration changes nothing', () => {
  prepareDatabase(database);
  const known = readMigrations();
  const broken = {
    number: known.length + 1,
    name: 'broken',
    checksum: 'x',
    sql: 'CREATE TABLE extra (id INTEGER) STRICT; SELECT missing;',
  };
  assert.throws(() => runMigrations(database, [...known, broken]), /missing/);
  assert.equal(database.prepare("SELECT name FROM sqlite_master WHERE name = 'extra'").get(), undefined);
});

test('a transaction that tries to wait is refused and undone', () => {
  prepareDatabase(database);
  assert.throws(
    () =>
      inTransaction(database, () => {
        database.exec(
          "INSERT INTO staff (staff_id, name, role, is_active) VALUES ('01900000-0000-7000-8000-000000000001', 'A', 'cashier', 1)",
        );
        return Promise.resolve();
      }),
    { code: 'transactionNotSynchronous' },
  );
  assert.equal(readValue('SELECT count(*) FROM staff'), 0);
});
