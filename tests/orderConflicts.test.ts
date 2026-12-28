import assert from 'node:assert/strict';
import { rupees } from '@ruby/business-rules';
import type { OrderView } from '@ruby/desktop-database';
import { afterEach, beforeEach, test } from 'vitest';
import type { Counter } from './support/shop.ts';
import { cash, cashier, change, manager, read, refund, TwoCounters } from './support/twoCounters.ts';

let two: TwoCounters;
let first: Counter;
let second: Counter;
beforeEach(async () => {
  two = await TwoCounters.open();
  ({ first, second } = two);
});
afterEach(() => two.close());

type Shown = Pick<OrderView, 'stage' | 'totalPaisa' | 'keptPaisa' | 'reviewReason'>;
/** Both counters must show the same, or sync did not do its work. */
function both(orderId: string): Shown {
  const { stage, totalPaisa, keptPaisa, reviewReason, lines } = read(first, orderId);
  const shown = { stage, totalPaisa, keptPaisa, reviewReason };
  const other = read(second, orderId);
  assert.deepEqual(other.lines, lines);
  for (const key of ['stage', 'totalPaisa', 'keptPaisa', 'reviewReason'] as const) assert.equal(other[key], shown[key]);
  return shown;
}
const total = rupees(1_350);

test('changes of one counter arrive on the other, with money, items and stage', async () => {
  const orderId = await two.sharedOrder({ payment: null });
  const { lines } = read(first, orderId);
  change(first, orderId, { lines: lines.slice(0, 1) }, cashier);
  change(first, orderId, { payment: cash(1_100) }, cashier);
  change(first, orderId, { stage: 'ready' }, cashier);
  await two.syncAll();
  assert.deepEqual(both(orderId), {
    stage: 'ready',
    totalPaisa: rupees(1_100),
    keptPaisa: rupees(1_100),
    reviewReason: null,
  });
  change(second, orderId, { stage: 'cancelled', refund: refund(1_100) });
  await two.syncAll();
  assert.deepEqual(both(orderId), { stage: 'cancelled', totalPaisa: rupees(1_100), keptPaisa: 0, reviewReason: null });
  assert.equal(await two.shop.cloud.count('refunds'), 1);
  assert.equal(await two.shop.cloud.count('approvals'), 1);
});

test('an echo of the own work changes nothing, so an open screen stays valid', async () => {
  const orderId = await two.sharedOrder({ payment: null });
  change(first, orderId, { stage: 'ready' });
  const { version } = read(first, orderId);
  await two.syncAll();
  await two.syncAll();
  assert.equal(read(first, orderId).version, version);
});

test('payment on both counters: both are kept and the order is shown as overpaid', async () => {
  const orderId = await two.sharedOrder({ payment: null });
  change(first, orderId, { payment: cash(1_350) }, cashier, false);
  change(second, orderId, { payment: cash(1_350) }, cashier, false);
  await two.syncAll();
  assert.deepEqual(both(orderId), {
    stage: 'kitchen',
    totalPaisa: total,
    keptPaisa: rupees(2_700),
    reviewReason: 'overpaid',
  });
  assert.equal(second.status().needsReview, 1);
  change(second, orderId, { refund: refund(1_350) });
  await two.syncAll();
  assert.deepEqual(both(orderId), { stage: 'kitchen', totalPaisa: total, keptPaisa: total, reviewReason: null });
  assert.equal(second.status().needsReview, 0);
});

test('paid on one, cancelled on the other: the payment stays and a person must look', async () => {
  const orderId = await two.sharedOrder({ payment: null });
  change(first, orderId, { stage: 'cancelled' });
  change(second, orderId, { payment: cash(1_350) }, cashier, false);
  await two.syncAll();
  const expected = { stage: 'cancelled', totalPaisa: total, keptPaisa: total, reviewReason: 'paidAndCancelled' };
  assert.deepEqual(both(orderId), expected);
  change(first, orderId, { refund: refund(1_350) });
  await two.syncAll();
  assert.deepEqual(both(orderId), { ...expected, keptPaisa: 0, reviewReason: null });
});

test('items edited on both: the first wins, the second is kept in the cloud, and a manager accepts it', async () => {
  const orderId = await two.sharedOrder({ payment: null });
  const [burger, fries] = read(first, orderId).lines;
  assert.ok(burger && fries);
  change(first, orderId, { lines: [burger] });
  change(second, orderId, { lines: [fries] });
  await two.syncAll();
  const expected = { stage: 'kitchen', totalPaisa: rupees(1_100), keptPaisa: 0, reviewReason: 'editedOnBoth' };
  assert.deepEqual(both(orderId), expected);
  const [kept] = await two.shop.cloud.rows<{ item: string }>(
    `SELECT entry::jsonb #>> '{payload,details,lines,0,itemName}' AS item FROM sync_entries
     WHERE device_id = '${second.device.deviceId}' AND kind = 'orderChanged'`,
  );
  assert.equal(kept?.item, 'Test fries');
  assert.throws(() => change(second, orderId, { isReviewed: true, reason: null }, cashier), { code: 'managerNeeded' });
  change(second, orderId, { isReviewed: true, reason: null }, manager);
  await two.syncAll();
  assert.deepEqual(both(orderId), { ...expected, reviewReason: null });
});

test('stage moved on both: the later stage wins', async () => {
  const orderId = await two.sharedOrder();
  change(first, orderId, { stage: 'ready' }, cashier, false);
  change(first, orderId, { stage: 'completed' }, cashier, false);
  change(second, orderId, { stage: 'ready' }, cashier, false);
  await two.syncAll();
  assert.deepEqual(both(orderId), { stage: 'completed', totalPaisa: total, keptPaisa: total, reviewReason: null });
});

test('completed on one and cancelled on the other: a person must look', async () => {
  const orderId = await two.sharedOrder();
  change(first, orderId, { stage: 'ready' });
  change(first, orderId, { stage: 'completed' });
  change(second, orderId, { stage: 'cancelled', refund: refund(1_350) });
  await two.syncAll();
  assert.equal(both(orderId).reviewReason, 'cancelledAndCompleted');
  assert.equal(both(orderId).keptPaisa, 0);
});

test('refunded on both: both refunds count, and nothing is hidden', async () => {
  const orderId = await two.sharedOrder();
  for (const counter of [first, second]) change(counter, orderId, { stage: 'cancelled', refund: refund(1_350) });
  await two.syncAll();
  assert.deepEqual(both(orderId), {
    stage: 'cancelled',
    totalPaisa: total,
    keptPaisa: rupees(-1_350),
    reviewReason: 'refundedTooMuch',
  });
});

test('a deleted order disappears on both, and its money stays in the cloud', async () => {
  const orderId = await two.sharedOrder();
  change(first, orderId, { isDeleted: true, refund: refund(1_350) });
  await two.syncAll();
  for (const counter of [first, second]) {
    assert.deepEqual(counter.rows('SELECT is_hidden AS hidden, stage FROM orders'), [
      { hidden: 1, stage: 'cancelled' },
    ]);
  }
  assert.equal(await two.shop.cloud.count('payments'), 1);
  assert.equal(await two.shop.cloud.count('orders'), 1);
});

test('work done while a page is read is sent first, so the page never undoes it', async () => {
  const orderId = await two.sharedOrder({ payment: null });
  change(first, orderId, { stage: 'ready' });
  await two.sync(first);
  change(second, orderId, { payment: cash(1_350) }, cashier, false);
  await two.syncAll();
  assert.deepEqual(both(orderId), { stage: 'ready', totalPaisa: total, keptPaisa: total, reviewReason: null });
});

test('syncing again and again adds nothing twice', async () => {
  const orderId = await two.sharedOrder({ payment: null });
  change(first, orderId, { payment: cash(1_350) }, cashier);
  change(first, orderId, { stage: 'ready' }, cashier);
  await two.syncAll();
  const before = both(orderId);
  for (let round = 0; round < 3; round += 1) await two.syncAll();
  assert.deepEqual(both(orderId), before);
  assert.equal(await two.shop.cloud.count('payments'), 1);
});
