import assert from 'node:assert/strict';
import { createCloudClient, startSyncWorker } from '@ruby/desktop-backend';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { assertCloudHasExactly } from './support/checks.ts';
import { cloudTotals, counterTotals, Shop, type Counter } from './support/shop.ts';

let shop: Shop;
let counter: Counter;
beforeEach(async () => {
  shop = await Shop.open();
  counter = await shop.addCounter('D1');
});
afterEach(() => shop.close());

const week = (index: number): Date => new Date(Date.UTC(2026, 11, 20 + Math.floor(index / 72), 9, index % 60));

test('500 orders made during 7 days offline all reach the cloud once, with equal totals', async () => {
  counter.sell(500, week);
  assert.equal(counter.status().waiting, 500);
  assert.equal(await shop.cloud.count('orders'), 0);

  assert.deepEqual(await counter.sync(shop.address), { kind: 'upToDate' });

  await assertCloudHasExactly(shop, counter, 500);
  const days = await cloudTotals(shop.cloud);
  assert.equal(days.length, 7);
  assert.equal(
    days.reduce((sum, day) => sum + day.sales, 0),
    500 * 135_000,
  );
});

test('selling goes on while 500 old orders are being sent, and new orders follow at once', async () => {
  counter.sell(500, week);
  const worker = startSyncWorker(counter.database, createCloudClient(shop.address, counter.device.credential));
  const saveTimes: number[] = [];
  for (let index = 0; index < 100; index += 1) {
    const started = performance.now();
    counter.sell(1);
    saveTimes.push(performance.now() - started);
    worker.wake();
    await new Promise((resolve) => setImmediate(resolve));
  }
  await expect.poll(() => counter.status().waiting, { timeout: 20_000 }).toBe(0);
  await worker.stop();

  await assertCloudHasExactly(shop, counter, 600);
  const slowest = Math.max(...saveTimes);
  assert.ok(slowest < 100, `one sale took ${slowest} ms to save`);
});

test('two counters sell offline, then both hold every order from both', async () => {
  const second = await shop.addCounter('M1');
  // Papers are only made for a chosen printer.
  second.database.exec("UPDATE counter_settings SET printer_name = 'Test printer'");
  counter.sell(120, week);
  second.sell(90, week);

  await Promise.all([counter.sync(shop.address), second.sync(shop.address)]);
  await Promise.all([counter.sync(shop.address), second.sync(shop.address)]);

  const cloud = await cloudTotals(shop.cloud);
  assert.equal(await shop.cloud.count('orders'), 210);
  assert.deepEqual(counterTotals(counter), cloud);
  assert.deepEqual(counterTotals(second), cloud);
  assert.deepEqual(second.rows('SELECT count(*) AS total FROM orders WHERE source_device_id IS NOT NULL'), [
    { total: 120 },
  ]);
  assert.deepEqual(
    second.rows('SELECT count(*) AS total FROM print_jobs'),
    [{ total: 180 }],
    'a downloaded order was printed',
  );
  assert.deepEqual(
    second.rows('SELECT count(*) AS total FROM sync_outbox'),
    [{ total: 90 }],
    'a downloaded order was sent back',
  );
});
