import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { readSetupCode } from '@ruby/business-rules';
import { afterEach, beforeEach, test } from 'vitest';
import { TestDatabase } from './test-support/testDatabase.ts';

const program = fileURLToPath(new URL('./setUp.ts', import.meta.url));
let database: TestDatabase;
beforeEach(async () => {
  database = await TestDatabase.create();
});
afterEach(() => database.drop());

/** Runs the real command, as the person who runs the server does. */
async function run(...words: string[]): Promise<string> {
  const { user, password, port, database: name } = database.ownerConnection();
  const url = new URL(`postgres://127.0.0.1:${String(port)}/${String(name)}`);
  url.username = String(user);
  url.password = String(password);
  const env = { ...process.env, MIGRATION_DATABASE_URL: url.href, DATABASE_TLS: 'off' };
  return (await promisify(execFile)(process.execPath, ['--no-warnings', program, ...words], { env })).stdout;
}

test('the setup command adds a restaurant and makes codes, and wrong input changes nothing', async () => {
  const output = await run('restaurant', 'Test restaurant', '04:00');
  const restaurantId = /Restaurant ID: (\S+)/.exec(output)?.[1] ?? '';
  await run('counter', restaurantId, 'Counter 2');
  assert.deepEqual(await database.rows('SELECT restaurant_id, name, day_end_minutes FROM restaurants'), [
    { restaurant_id: restaurantId, name: 'Test restaurant', day_end_minutes: 240 },
  ]);
  const codes = await database.rows<{ code_hash: Buffer; device_name: string }>(
    'SELECT code_hash, device_name FROM device_setup_codes ORDER BY device_name',
  );
  assert.deepEqual(
    codes.map((code) => code.device_name),
    ['Counter 1', 'Counter 2'],
  );
  const shown = readSetupCode(/counter: (\S+)/.exec(output)?.[1] ?? '');
  assert.deepEqual(codes[0]?.code_hash, createHash('sha256').update(shown).digest());

  const { deviceId } = await database.addDevice(restaurantId, 'D1');
  await run('block', restaurantId, 'D1');
  assert.deepEqual(await database.rows('SELECT device_id, status FROM devices'), [
    { device_id: deviceId, status: 'blocked' },
  ]);
  assert.deepEqual(await database.rows('SELECT action, record_id FROM access_log'), [
    { action: 'deviceBlocked', record_id: deviceId },
  ]);
  await assert.rejects(run('block', restaurantId, 'D9'), /D9 was not found/);

  await assert.rejects(run('restaurant', 'Test restaurant', '25:00'), /day end must be a time/);
  await assert.rejects(run('counter', 'x', 'Counter 3'), /restaurant ID/);
  await assert.rejects(run('restaurant', 'Test restaurant'), /Use: restaurant/);
  assert.equal(await database.count('restaurants'), 1);
  assert.equal(await database.count('device_setup_codes'), 2);
});
