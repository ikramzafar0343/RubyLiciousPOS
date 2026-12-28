import assert from 'node:assert/strict';
import { createServer, type AddressInfo } from 'node:net';
import { afterAll, beforeAll, test } from 'vitest';
import { openPostgres, type PostgresServer } from '@ruby/cloud-database/test-server';
import { ApiProcess } from './support/apiProcess.ts';
import { NewCounter } from './support/newCounter.ts';

/** With signs that need care in an address, as the passwords that Render makes. */
const secrets = {
  RUBY_OWNER_PASSWORD: 'own/er+Pass%word=',
  RUBY_API_PASSWORD: 'a/pi+Pass%word==',
  FIRST_SETUP_CODE: 'k7mdq-x4tb2',
};
let postgres: PostgresServer;
let adminUrl = '';
beforeAll(async () => {
  postgres = await openPostgres();
  // Render gives a login that owns the database and may add logins, but is not a superuser.
  await postgres.asAdmin(
    `CREATE ROLE host_login LOGIN CREATEROLE CREATEDB PASSWORD '${postgres.password}'`,
    'CREATE DATABASE ruby_pos OWNER host_login',
  );
  const url = new URL(`postgresql://127.0.0.1:${postgres.port}/ruby_pos`);
  url.username = 'host_login';
  url.password = postgres.password;
  adminUrl = url.href;
});
afterAll(() => postgres.stop());

const rows = (sql: string): Promise<unknown[]> => postgres.rows('ruby_pos', sql);
async function startServer(changes: NodeJS.ProcessEnv = {}): Promise<ApiProcess> {
  const probe = createServer();
  await new Promise<void>((resolve) => probe.listen(0, '127.0.0.1', resolve));
  const { port } = probe.address() as AddressInfo;
  await new Promise((resolve) => probe.close(resolve));
  const settings = { ADMIN_DATABASE_URL: adminUrl, RESTAURANT_NAME: 'Test restaurant', ...secrets, ...changes };
  const api = new ApiProcess(port, settings, 'startOnRender.ts');
  await api.start();
  return api;
}

test('an empty database on Render becomes a server on which a new PC is set up once', async () => {
  const counter = new NewCounter();
  try {
    const first = await startServer();
    const ready = await counter.setUp(`http://127.0.0.1:${first.port}`, secrets.FIRST_SETUP_CODE);
    assert.deepEqual(ready, { kind: 'ready', restaurantName: 'Test restaurant', numberSeries: 'D1' });
    assert.equal(await first.stop('SIGTERM'), 0);

    // The free plan stops and starts the server often. The used code does not come back.
    const second = await startServer();
    assert.match(second.output, /The database was ready/);
    assert.deepEqual(
      await rows('SELECT count(*)::int AS codes, count(device_id)::int AS used FROM device_setup_codes'),
      [{ codes: 1, used: 1 }],
    );
    await second.stop('SIGTERM');

    // A new code in the panel is for the next counter.
    const third = await startServer({ FIRST_SETUP_CODE: 'NEXT234567' });
    assert.deepEqual(await rows('SELECT device_name FROM device_setup_codes ORDER BY device_name'), [
      { device_name: 'Counter 1' },
      { device_name: 'Counter 2' },
    ]);
    await third.stop('SIGTERM');
    for (const api of [first, second, third]) {
      for (const secret of [...Object.values(secrets), 'K7MDQX4TB2', postgres.password]) {
        assert.equal(api.output.includes(secret), false);
      }
    }
  } finally {
    counter.close();
  }
});

test('the API works with its limited login, and two servers can start together', async () => {
  const both = await Promise.all([startServer(), startServer()]);
  const logins = await rows(
    "SELECT DISTINCT usename::text AS login FROM pg_stat_activity WHERE datname = 'ruby_pos' AND usename <> 'postgres'",
  );
  assert.deepEqual(logins, [{ login: 'ruby_api' }]);
  assert.deepEqual(await rows("SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = 'ruby_api'"), [
    { rolsuper: false, rolbypassrls: false },
  ]);
  assert.deepEqual(await rows('SELECT count(*)::int AS restaurants FROM restaurants'), [{ restaurants: 1 }]);
  for (const api of both) await api.stop('SIGTERM');
});
