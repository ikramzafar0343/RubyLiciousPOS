import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, test } from 'vitest';
import { assertCloudHasExactly, sendRaw, seededRandom, waitingEntries } from './support/checks.ts';
import { counterTotals, roomyLimits, Shop, type Counter } from './support/shop.ts';

const syncProgram = fileURLToPath(new URL('./support/syncUntilStopped.ts', import.meta.url));

let shop: Shop;
let counter: Counter;
beforeEach(async () => {
  shop = await Shop.open(roomyLimits);
  counter = await shop.addCounter('D1');
});
afterEach(() => shop.close());

test('orders saved before the app closes are sent at the next start', async () => {
  counter.sell(3);
  counter.restart();
  assert.equal(counter.status().waiting, 3);
  assert.deepEqual(await counter.sync(shop.address), { kind: 'upToDate' });
  await assertCloudHasExactly(shop, counter, 3);
});

test('killing the counter app again and again while it sends 500 orders loses and repeats nothing', async () => {
  counter.sell(500);
  const random = seededRandom(99);
  let kills = 0;
  for (let round = 0; counter.status().waiting > 0; round += 1) {
    const before = counter.status().waiting;
    const app = spawn(process.execPath, ['--no-warnings', syncProgram, counter.path, shop.address, '500'], {
      env: { ...process.env, TEST_DEVICE_LOGIN: counter.device.credential },
      stdio: ['ignore', 'ignore', 'inherit'],
    });
    const exit = once(app, 'exit') as Promise<[number | null, NodeJS.Signals | null]>;
    // Wait until it has begun to send, then kill it a moment later.
    while (app.exitCode === null && counter.status().waiting === before) await pause(1);
    await pause(random() * 12);
    if (round < 12) app.kill('SIGKILL');
    const [, signal] = await exit;
    if (signal === 'SIGKILL') kills += 1;
  }
  assert.ok(kills >= 3, `the app was killed only ${kills} times`);
  await counter.sync(shop.address);
  await assertCloudHasExactly(shop, counter, 500);
});

test('a clock that is wrong by a day changes nothing in the feed order and is reported', async () => {
  const second = await shop.addCounter('M1');
  const tomorrow = (): Date => new Date(Date.now() + 86_400_000);
  counter.sell(1, tomorrow);
  second.sell(1);
  await counter.sync(shop.address);
  await second.sync(shop.address);
  const feed = await shop.cloud.rows(
    `SELECT o.order_number AS number FROM sync_feed f JOIN sync_entries e USING (restaurant_id, mutation_id)
     JOIN orders o ON o.order_id = e.record_id ORDER BY f.position`,
  );
  assert.deepEqual(feed, [{ number: 'D1-001' }, { number: 'M1-001' }]);

  counter.sell(1);
  const answer = await sendRaw(shop.address, counter, waitingEntries(counter), {
    body: { deviceTime: tomorrow().toISOString() },
  });
  assert.equal(answer.status, 200);
  assert.ok(Math.abs(Number(answer.body['clockDifferenceSeconds']) - 86_400) <= 2);
  const [device] = await shop.cloud.rows<{ seconds: string }>(
    'SELECT clock_difference_seconds AS seconds FROM devices WHERE device_id = $1',
    [counter.device.deviceId],
  );
  assert.ok(Math.abs(Number(device?.seconds) - 86_400) <= 2);
});

test('a PC restored from an old backup cannot overwrite newer sales with its repeated numbers', async () => {
  counter.sell(5);
  await counter.sync(shop.address);
  const before = counterTotals(counter);
  // The backup was made after the first 2 sales. The PC then sells again with sequence 3 and number D1-003.
  counter.database.exec(`UPDATE device SET last_sync_sequence = 2;
    UPDATE order_counters SET last_number = 2;
    DROP TRIGGER orders_no_delete; DROP TRIGGER payments_no_delete;
    CREATE TEMP TABLE newer AS SELECT record_id FROM sync_outbox WHERE sequence > 2;
    DELETE FROM print_jobs WHERE order_id IN newer; DELETE FROM payments WHERE order_id IN newer;
    DELETE FROM order_lines WHERE order_id IN newer; DELETE FROM orders WHERE order_id IN newer;
    DELETE FROM sync_outbox WHERE sequence > 2;`);
  counter.sell(1);

  const result = await counter.sync(shop.address);
  assert.deepEqual([result.kind, 'code' in result && result.code], ['refused', 'sequenceReused']);
  assert.equal(counter.status().waiting, 1, 'the new sale must stay safely on the PC');
  assert.equal(await shop.cloud.count('orders'), 5);
  assert.equal(before[0]?.orders, 5);
});

const pause = (milliseconds: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, milliseconds));
