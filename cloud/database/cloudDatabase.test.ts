import assert from 'node:assert/strict';
import { createUuidV7 } from '@ruby/business-rules';
import { Client, type QueryResultRow } from 'pg';
import { afterEach, beforeEach, test } from 'vitest';
import { readMigrations, runMigrations } from './index.ts';
import { TestDatabase } from './test-support/testDatabase.ts';

let database: TestDatabase;
beforeEach(async () => {
  database = await TestDatabase.create();
});
afterEach(() => database.drop());

/** Runs as the limited API login, inside one transaction for one restaurant. */
async function asApi<Row extends QueryResultRow>(restaurantId: string | null, sql: string): Promise<Row[]> {
  const client = new Client(database.apiConnection());
  await client.connect();
  try {
    await client.query('BEGIN');
    if (restaurantId) await client.query("SELECT set_config('app.restaurant_id', $1, true)", [restaurantId]);
    const { rows } = await client.query<Row>(sql);
    await client.query('COMMIT');
    return rows;
  } finally {
    await client.end();
  }
}

test('migrations run once, even when two deployments start together', async () => {
  const empty = await TestDatabase.create({ migrate: false });
  const [first, second] = await Promise.all([empty.migrate(), empty.migrate()]);
  const names = (await readMigrations()).map((migration) => migration.name);
  assert.deepEqual([...first, ...second].sort(), names);
  assert.deepEqual(await empty.migrate(), []);
  await empty.drop();
});

test('an edited migration, a newer database and a broken migration are refused and change nothing', async () => {
  const known = await readMigrations();
  const [first] = known;
  assert.ok(first);
  const client = await database.owner.connect();
  try {
    await assert.rejects(runMigrations(client, [{ ...first, checksum: 'changed' }]), /edited after use/);
    await assert.rejects(runMigrations(client, []), /does not know/);
    const broken = {
      number: known.length + 1,
      name: 'broken',
      checksum: 'x',
      sql: 'CREATE TABLE extra (); SELECT no;',
    };
    await assert.rejects(runMigrations(client, [...known, broken]), /does not exist/);
  } finally {
    client.release();
  }
  assert.deepEqual(await database.rows("SELECT to_regclass('extra') AS extra"), [{ extra: null }]);
});

test('the API login cannot change or erase sales, or touch the tables themselves', async () => {
  const restaurantId = await database.addRestaurant();
  for (const table of [
    'orders',
    'order_lines',
    'payments',
    'refunds',
    'approvals',
    'cash_movements',
    'menu_prices',
    'menu_pictures',
    'stock_movements',
    'activity_log',
    'sync_entries',
    'sync_feed',
    'access_log',
    'staff_changes',
  ]) {
    await assert.rejects(asApi(restaurantId, `DELETE FROM ${table}`), /permission denied/, table);
    await assert.rejects(asApi(restaurantId, `UPDATE ${table} SET restaurant_id = restaurant_id`), /permission denied/);
    await assert.rejects(asApi(restaurantId, `TRUNCATE ${table}`), /permission denied/);
  }
  await assert.rejects(asApi(restaurantId, 'CREATE TABLE extra ()'), /permission denied/);
  const { deviceId } = await database.addDevice(restaurantId, 'D1');
  await asApi(restaurantId, "UPDATE devices SET status = 'blocked'");
  await assert.rejects(asApi(restaurantId, "UPDATE devices SET status = 'active'"), /cannot be used again/);
  await assert.rejects(asApi(restaurantId, `UPDATE devices SET device_id = '${deviceId}'`), /permission denied/);
  await assert.rejects(asApi(restaurantId, 'ALTER TABLE orders DISABLE ROW LEVEL SECURITY'), /must be owner/);
});

test('one restaurant never sees or writes the records of another', async () => {
  const mine = await database.addRestaurant();
  const other = await database.addRestaurant();
  const device = await database.addDevice(other, 'D1');
  await database.addStaff(other, createUuidV7(new Date()));

  assert.deepEqual(await asApi(mine, `SELECT name FROM devices WHERE device_id = '${device.deviceId}'`), []);
  assert.deepEqual(await asApi(mine, 'SELECT restaurant_id FROM restaurants'), [{ restaurant_id: mine }]);
  assert.deepEqual(await asApi(null, 'SELECT restaurant_id FROM restaurants'), []);
  assert.deepEqual(await asApi(null, 'SELECT staff_id FROM staff'), []);
  const steal = `INSERT INTO sync_entries (restaurant_id, mutation_id, device_id, sequence, schema_version, kind,
                   record_id, fingerprint, entry, outcome)
                 VALUES ('${other}', gen_random_uuid(), '${device.deviceId}', 1, 1, 'orderCreated',
                   gen_random_uuid(), sha256('x'), '{}', 'applied')`;
  await assert.rejects(asApi(mine, steal), /row-level security/);
});

test('every table with a restaurant has row security, and the API login cannot bypass it', async () => {
  const unprotected = await database.rows(
    `SELECT c.relname AS name FROM pg_class c JOIN pg_attribute a ON a.attrelid = c.oid
     WHERE c.relkind = 'r' AND a.attname = 'restaurant_id' AND NOT c.relrowsecurity`,
  );
  assert.deepEqual(unprotected, []);
  const [role] = await database.rows(
    "SELECT rolsuper, rolbypassrls, rolcreaterole, rolcreatedb FROM pg_roles WHERE rolname = 'ruby_api'",
  );
  assert.deepEqual(role, { rolsuper: false, rolbypassrls: false, rolcreaterole: false, rolcreatedb: false });
});
