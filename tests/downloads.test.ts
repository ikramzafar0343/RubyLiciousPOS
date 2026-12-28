import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, test } from 'vitest';
import { seededRandom } from './support/checks.ts';
import { counterTotals, roomyLimits, Shop, type Counter } from './support/shop.ts';

const syncProgram = fileURLToPath(new URL('./support/syncUntilStopped.ts', import.meta.url));

let shop: Shop;
let seller: Counter;
let reader: Counter;
beforeEach(async () => {
  shop = await Shop.open(roomyLimits);
  seller = await shop.addCounter('D1');
  reader = await shop.addCounter('M1');
});
afterEach(() => shop.close());

const orderCount = (counter: Counter): number => counter.rows('SELECT order_id FROM orders').length;

test('a fault while saving downloaded orders keeps none of that page and skips none of it later', async () => {
  seller.sell(120);
  await seller.sync(shop.address);
  reader.database.exec(`CREATE TRIGGER full_disk BEFORE INSERT ON orders
    WHEN (SELECT count(*) FROM orders) = 70 BEGIN SELECT RAISE(ABORT, 'forced failure'); END`);
  await assert.rejects(reader.sync(shop.address), /forced failure/);
  assert.equal(orderCount(reader), 50, 'only the first complete page may be kept');
  assert.deepEqual(reader.rows('SELECT feed_position AS place FROM sync_state'), [{ place: 50 }]);

  reader.database.exec('DROP TRIGGER full_disk');
  assert.deepEqual(await reader.sync(shop.address), { kind: 'upToDate' });
  assert.deepEqual(counterTotals(reader), counterTotals(seller));
});

test('killing a counter again and again while it downloads 500 orders loses none of them', async () => {
  seller.sell(500);
  await seller.sync(shop.address);
  const random = seededRandom(5);
  let kills = 0;
  for (let round = 0; orderCount(reader) < 500; round += 1) {
    const before = orderCount(reader);
    const app = spawn(process.execPath, ['--no-warnings', syncProgram, reader.path, shop.address, '500'], {
      env: { ...process.env, TEST_DEVICE_LOGIN: reader.device.credential },
      stdio: ['ignore', 'ignore', 'inherit'],
    });
    const exit = once(app, 'exit') as Promise<[number | null, NodeJS.Signals | null]>;
    while (app.exitCode === null && orderCount(reader) === before) await pause(1);
    await pause(random() * 12);
    if (round < 12) app.kill('SIGKILL');
    const [, signal] = await exit;
    if (signal === 'SIGKILL') kills += 1;
  }
  assert.ok(kills >= 3, `the app was killed only ${kills} times`);
  assert.deepEqual(await reader.sync(shop.address), { kind: 'upToDate' });
  assert.deepEqual(counterTotals(reader), counterTotals(seller));
});

const pause = (milliseconds: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, milliseconds));
