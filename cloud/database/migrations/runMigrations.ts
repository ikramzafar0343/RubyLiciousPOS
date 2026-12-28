import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import type { ClientBase } from 'pg';

interface Migration {
  readonly number: number;
  readonly name: string;
  readonly sql: string;
  readonly checksum: string;
}

const oldestServerVersion = 180_000;
/** Any fixed number works. It lets only one migration run at a time on a database. */
const migrationLock = 7_829_001;

/** Runs new migrations once, in order. A deployment step for the ruby_owner login, never part of app start. */
export async function runMigrations(client: ClientBase, migrations?: readonly Migration[]): Promise<string[]> {
  const known = migrations ?? (await readMigrations());
  await requireSafeServer(client);
  await client.query("SET lock_timeout = '5s'");
  await client.query('SELECT pg_advisory_lock($1)', [migrationLock]);
  try {
    await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      number integer PRIMARY KEY,
      name text NOT NULL,
      checksum text NOT NULL,
      applied_at timestamptz NOT NULL DEFAULT now()
    )`);
    const waiting = await findNewMigrations(client, known);
    for (const migration of waiting) await runOne(client, migration);
    return waiting.map((migration) => migration.name);
  } finally {
    await client.query('SELECT pg_advisory_unlock($1)', [migrationLock]);
  }
}

async function requireSafeServer(client: ClientBase): Promise<void> {
  const version = await client.query<{ number: number }>(
    "SELECT current_setting('server_version_num')::integer AS number",
  );
  if ((version.rows[0]?.number ?? 0) < oldestServerVersion) throw new Error('PostgreSQL 18 or later is required');

  const role = await client.query<{ unsafe: boolean }>(
    "SELECT rolsuper OR rolbypassrls AS unsafe FROM pg_roles WHERE rolname = 'ruby_api'",
  );
  const [api] = role.rows;
  if (!api) throw new Error('The ruby_api role is missing. Run setup/createRoles.sql first');
  if (api.unsafe) throw new Error('The ruby_api role must not be a superuser or bypass row security');
}

async function findNewMigrations(client: ClientBase, known: readonly Migration[]): Promise<Migration[]> {
  const applied = await client.query<{ number: number; checksum: string }>(
    'SELECT number, checksum FROM schema_migrations ORDER BY number',
  );
  for (const saved of applied.rows) {
    const migration = known.find((entry) => entry.number === saved.number);
    if (!migration) throw new Error(`The database has migration ${saved.number}, which this version does not know`);
    if (migration.checksum !== saved.checksum) throw new Error(`Migration ${migration.name} was edited after use`);
  }
  const last = applied.rows.at(-1)?.number ?? 0;
  return known.filter((migration) => migration.number > last);
}

async function runOne(client: ClientBase, migration: Migration): Promise<void> {
  await client.query('BEGIN');
  try {
    await client.query(migration.sql);
    await client.query('INSERT INTO schema_migrations (number, name, checksum) VALUES ($1, $2, $3)', [
      migration.number,
      migration.name,
      migration.checksum,
    ]);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }
}

export async function readMigrations(folder: URL = new URL('./', import.meta.url)): Promise<Migration[]> {
  const names = (await readdir(folder)).filter((file) => /^\d{4}_[a-z_]+\.sql$/.test(file)).sort();
  const migrations: Migration[] = [];
  for (const [index, file] of names.entries()) {
    const number = Number(file.slice(0, 4));
    if (number !== index + 1) throw new Error('Migration numbers must be 1, 2, 3 with none missing');
    const sql = (await readFile(new URL(file, folder), 'utf8')).replaceAll('\r\n', '\n');
    migrations.push({ number, name: file.slice(0, -4), sql, checksum: createHash('sha256').update(sql).digest('hex') });
  }
  return migrations;
}
