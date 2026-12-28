import assert from 'node:assert/strict';
import { createUuidV7, rupees } from '@ruby/business-rules';
import { readMenu as readCounterMenu } from '@ruby/desktop-database';
import type { ManagerProof } from '@ruby/contracts';
import { startShift } from '@ruby/desktop-backend/test-support/actions';
import { makeOrder, testCashier, testManager } from '@ruby/desktop-backend/test-support';
import { saveNewOrder } from '@ruby/desktop-backend';
import type { OrderChangeRequest } from '@ruby/orders';
import { afterEach, beforeEach, test } from 'vitest';
import { cashier, manager, ShopPhone } from './support/phone.ts';
import { roomyLimits, Shop, type Counter } from './support/shop.ts';
import { cash, change, newId, read } from './support/twoCounters.ts';

let shop: Shop;
let one: ShopPhone;
let counter: Counter;
beforeEach(async () => {
  shop = await Shop.open(roomyLimits);
  one = await ShopPhone.open(shop);
  counter = await shop.addCounter('D1');
  counter.database
    .prepare("INSERT INTO staff (staff_id, name, role, is_active) VALUES (?, 'Test manager', 'manager', 1)")
    .run(testManager.staffId);
  startShift(counter.database, { shiftId: newId(), openingPaisa: rupees(5_000) }, testCashier, new Date());
});
afterEach(async () => {
  await one.close();
  await shop.close();
});

async function syncBoth(): Promise<void> {
  for (let round = 0; round < 2; round += 1) {
    await one.syncAll();
    assert.deepEqual(await counter.sync(shop.address), { kind: 'upToDate' });
  }
  await one.syncAll();
}
const onPhone = (orderId: string) => one.phone.do('readOrder', { orderId });

async function changeOnPhone(
  orderId: string,
  changes: Partial<OrderChangeRequest>,
  proof: ManagerProof | null = null,
): Promise<void> {
  const { version, stage, orderType, tableName, customerPhone, deliveryAddress, lines } = await onPhone(orderId);
  const present = { orderId, version, stage, orderType, tableName, customerPhone, deliveryAddress, lines };
  const nothing = { payment: null, refund: null, isDeleted: false, isReviewed: false, reason: 'Test reason' };
  const request = { ...present, ...nothing, changeId: createUuidV7(new Date()), ...changes };
  await one.phone.do('changeOrder', { change: request, manager: proof });
}

/** Both devices must show the same order. */
async function assertSame(orderId: string): Promise<void> {
  const facts = ({
    orderNumber,
    stage,
    totalPaisa,
    keptPaisa,
    lines,
    reviewReason,
  }: Awaited<ReturnType<typeof onPhone>>) => ({ orderNumber, stage, totalPaisa, keptPaisa, lines, reviewReason });
  assert.deepEqual(facts(await onPhone(orderId)), facts(read(counter, orderId)));
}

test('the phone and the counter start with exactly the same menu', async () => {
  assert.deepEqual(await one.phone.do('readMenu', null), readCounterMenu(counter.database));
});

test('an order from the phone is paid and handed over on the counter, and the phone shows it', async () => {
  const [orderId] = await one.sell(1, { payment: null });
  assert.ok(orderId);
  await syncBoth();
  assert.equal(read(counter, orderId).orderNumber, 'M1-001');
  change(counter, orderId, { payment: cash(1_350) });
  change(counter, orderId, { stage: 'ready' });
  change(counter, orderId, { stage: 'completed' });
  await syncBoth();
  await assertSame(orderId);
  assert.equal((await onPhone(orderId)).stage, 'completed');
  assert.equal((await one.phone.do('readShift', null)).money.takenPaisa, 0, 'the cash is in the drawer of the counter');
});

test('both change the items of one order without internet: a person must look, and the phone can settle it', async () => {
  const [orderId] = await one.sell(1, { payment: null });
  assert.ok(orderId);
  await syncBoth();
  const [burger, fries] = read(counter, orderId).lines;
  assert.ok(burger && fries);
  change(counter, orderId, { lines: [fries] });
  await changeOnPhone(orderId, { lines: [burger] });
  assert.deepEqual(await counter.sync(shop.address), { kind: 'upToDate' });
  await syncBoth();
  await assertSame(orderId);
  assert.equal((await onPhone(orderId)).reviewReason, 'editedOnBoth');
  assert.equal((await one.phone.do('readStatus', null)).sync.needsReview, 1);
  await changeOnPhone(orderId, { isReviewed: true, reason: null }, manager);
  await syncBoth();
  await assertSame(orderId);
  assert.equal((await onPhone(orderId)).reviewReason, null);
  assert.equal((await one.phone.do('readStatus', null)).sync.needsReview, 0);
});

test('paid on both without internet: both payments are kept and shown', async () => {
  const [orderId] = await one.sell(1, { payment: null });
  assert.ok(orderId);
  await syncBoth();
  change(counter, orderId, { payment: cash(1_350) }, undefined, false);
  await changeOnPhone(orderId, { payment: cash(1_350) });
  await syncBoth();
  await assertSame(orderId);
  assert.deepEqual(
    [(await onPhone(orderId)).keptPaisa, (await onPhone(orderId)).reviewReason],
    [rupees(2_700), 'overpaid'],
  );
});

test('a new phone does not keep finished orders from before the last 7 days', async () => {
  const save = (days: number, stage: 'kitchen' | 'completed'): string => {
    const order = makeOrder();
    const time = new Date(Date.now() - days * 24 * 60 * 60_000);
    saveNewOrder(counter.database, order, testCashier.staffId, time);
    if (stage === 'completed') {
      change(counter, order.orderId, { stage: 'ready' });
      change(counter, order.orderId, { stage });
    }
    return order.orderId;
  };
  const [old, recent, stillOpen] = [save(20, 'completed'), save(3, 'completed'), save(20, 'kitchen')];
  await syncBoth();
  const ids = await one.phone.read(async (tables) => (await tables.all('orders')).map(({ orderId }) => orderId));
  assert.deepEqual([ids.includes(old), ids.includes(recent), ids.includes(stillOpen)], [false, true, true]);
});

test('a person who is removed is locked out of the phone at the next sync', async () => {
  await shop.cloud.owner.query('UPDATE staff SET is_active = false WHERE staff_id = $1', [cashier.staffId]);
  await shop.cloud.owner.query('UPDATE restaurants SET staff_version = md5(random()::text) || md5(random()::text)');
  await one.syncAll();
  const status = await one.phone.do('readStatus', null);
  assert.equal(status.phase, 'locked');
  assert.deepEqual(
    status.people.map(({ name }) => name),
    ['Test manager'],
  );
});
