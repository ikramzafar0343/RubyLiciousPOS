import assert from 'node:assert/strict';
import { rupees } from '@ruby/business-rules';
import { afterEach, beforeEach, test } from 'vitest';
import { assertCloudHasExactly } from './support/checks.ts';
import { roomyLimits, Shop, type Counter } from './support/shop.ts';
import { cash, cashier, change, read, TwoCounters } from './support/twoCounters.ts';

let shop: Shop;
let counter: Counter;
beforeEach(async () => {
  shop = await Shop.open(roomyLimits);
  counter = await shop.addCounter('D1');
});
afterEach(() => shop.close());

/** Puts the cloud back to how it was when only `kept` changes had arrived, as a restored backup does. */
async function restoreCloudTo(kept: number): Promise<void> {
  const lost = `(SELECT e.record_id FROM sync_entries e JOIN sync_feed f USING (mutation_id) WHERE f.position > ${kept})`;
  await shop.cloud.rows(`CREATE TABLE lost AS SELECT record_id FROM ${lost} AS l`);
  for (const sql of [
    'DELETE FROM refunds WHERE order_id IN (SELECT record_id FROM lost)',
    'DELETE FROM payments WHERE order_id IN (SELECT record_id FROM lost)',
    'DELETE FROM order_lines WHERE order_id IN (SELECT record_id FROM lost)',
    'DELETE FROM activity_log WHERE record_id IN (SELECT record_id FROM lost)',
    'DELETE FROM orders WHERE order_id IN (SELECT record_id FROM lost)',
    `DELETE FROM sync_feed WHERE position > ${kept}`,
    'DELETE FROM sync_entries WHERE record_id IN (SELECT record_id FROM lost)',
    `UPDATE devices d SET last_sequence =
       (SELECT coalesce(max(sequence), 0) FROM sync_entries e WHERE e.device_id = d.device_id)`,
    `UPDATE restaurants SET last_feed_position = ${kept}`,
    'DROP TABLE lost',
  ]) {
    await shop.cloud.rows(sql);
  }
}

test('a cloud restored from an old backup gets the missing orders again', async () => {
  counter.sell(20);
  await counter.sync(shop.address);
  await restoreCloudTo(12);
  assert.equal(await shop.cloud.count('orders'), 12);

  assert.deepEqual(await counter.sync(shop.address), { kind: 'upToDate' });
  await assertCloudHasExactly(shop, counter, 20);
});

test('after a cloud restore, a counter still gets every order, even if new sales already filled the old places', async () => {
  const other = await shop.addCounter('D2');
  const reader = await shop.addCounter('M1');
  counter.sell(10);
  await counter.sync(shop.address);
  other.sell(10);
  await other.sync(shop.address);
  await reader.sync(shop.address);
  await restoreCloudTo(5);

  // D1 sells and sends first. Its new sales now stand in the places where M1 had read the sales of D2.
  counter.sell(15);
  await counter.sync(shop.address);
  assert.equal(await shop.cloud.count('sync_feed'), 25);
  assert.deepEqual(await reader.sync(shop.address), { kind: 'upToDate' });
  assert.equal(reader.rows('SELECT order_id FROM orders').length, 35);

  for (const each of [other, counter, reader]) assert.deepEqual(await each.sync(shop.address), { kind: 'upToDate' });
  const orders = 'SELECT order_id FROM orders ORDER BY order_id';
  assert.equal(await shop.cloud.count('orders'), 35);
  assert.equal(reader.rows(orders).length, 35);
  assert.deepEqual(reader.rows(orders), counter.rows(orders));
});

test('changes to a lost order are sent again after the order itself', async () => {
  const two = await TwoCounters.open();
  await shop.close();
  ({ shop, first: counter } = two);
  const kept = await shop.cloud.count('sync_feed');
  const orderId = await two.sharedOrder({ payment: null });
  change(counter, orderId, { lines: read(counter, orderId).lines.slice(0, 1) }, cashier);
  change(counter, orderId, { payment: cash(1_100) }, cashier);
  await two.syncAll();
  await restoreCloudTo(kept);
  assert.equal(await shop.cloud.count('payments'), 0);

  await two.syncAll();
  for (const each of [two.first, two.second]) {
    const { totalPaisa, keptPaisa, reviewReason, lines } = read(each, orderId);
    assert.deepEqual([totalPaisa, keptPaisa, reviewReason, lines.length], [rupees(1_100), rupees(1_100), null, 1]);
  }
  assert.equal(await shop.cloud.count('payments'), 1);
  assert.equal(await shop.cloud.count('orders'), 1);
});
