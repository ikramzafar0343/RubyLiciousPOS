import assert from 'node:assert/strict';
import { connect, createServer, type AddressInfo, type Socket } from 'node:net';
import { TestDatabase } from '@ruby/cloud-database/test-support';
import type { Pool, PoolClient } from 'pg';
import { afterEach, beforeEach, test } from 'vitest';
import { createPool, inRestaurant } from './database.ts';

let database: TestDatabase;
let restaurantId: string;
beforeEach(async () => {
  database = await TestDatabase.create();
  restaurantId = await database.addRestaurant();
});
afterEach(() => database.drop());

const readName = async (client: PoolClient): Promise<unknown> =>
  (await client.query<{ name: string }>('SELECT name FROM restaurants')).rows[0]?.name;

test('a deadlock runs the whole transaction again, but not for ever', async () => {
  const pool = createPool(database.apiConnection(), 2, () => undefined);
  const failTimes = async (failures: number): Promise<number> => {
    let attempts = 0;
    await inRestaurant(pool, restaurantId, async (client) => {
      attempts += 1;
      if (attempts <= failures) await client.query("DO $$ BEGIN RAISE EXCEPTION USING ERRCODE = '40P01'; END $$");
    }).catch((error: unknown) => {
      assert.equal((error as { code?: string }).code, '40P01');
      attempts += 100;
    });
    return attempts;
  };
  assert.equal(await failTimes(2), 3);
  assert.equal(await failTimes(9), 103);
  await pool.end();
});

test('connections that go silent without closing are given up, and work continues on new ones', async () => {
  const { port } = database.apiConnection();
  const sockets: Array<{ outside: Socket; inside: Socket }> = [];
  const proxy = createServer((outside) => {
    const inside = connect(Number(port), '127.0.0.1');
    for (const socket of [outside, inside]) socket.on('error', () => socket.destroy());
    outside.pipe(inside).pipe(outside);
    sockets.push({ outside, inside });
  });
  await new Promise<void>((resolve) => proxy.listen(0, '127.0.0.1', resolve));
  const pool: Pool = createPool(
    { ...database.apiConnection(), port: (proxy.address() as AddressInfo).port },
    3,
    () => undefined,
  );
  const useAll = (): Promise<unknown[]> => Promise.all([1, 2, 3].map(() => inRestaurant(pool, restaurantId, readName)));
  await useAll();
  assert.equal(sockets.length, 3);

  // The network drops everything on these connections and tells neither side.
  for (const { outside, inside } of sockets) {
    outside.unpipe(inside);
    inside.unpipe(outside);
    outside.resume();
  }
  const answers = await Promise.allSettled([1, 2, 3].map(() => inRestaurant(pool, restaurantId, readName)));
  assert.ok(answers.every((answer) => answer.status === 'rejected'));
  assert.deepEqual(await useAll(), ['Test restaurant', 'Test restaurant', 'Test restaurant']);

  await pool.end();
  for (const { outside, inside } of sockets) {
    outside.destroy();
    inside.destroy();
  }
  await new Promise((resolve) => proxy.close(resolve));
});
