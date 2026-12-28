import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'vitest';
import { createUuidV7, rupees } from '@ruby/business-rules';
import {
  countOrders,
  readActivity,
  readFinishedOrders,
  readOpenOrders,
  searchOrders,
  type OrderSearch,
} from '@ruby/desktop-database';
import {
  makeOrder,
  newTestDatabase,
  testCashier,
  testManager,
  testNow,
  type TestDatabase,
} from '../../../test-support/orderFixtures.ts';
import { changeOrder } from '../orders/changeOrder.ts';
import type { NewOrderRequest } from '../orders/newOrderRequest.ts';
import { saveNewOrder } from '../orders/saveNewOrder.ts';
import { startShift } from '../shifts/shifts.ts';
import { readDashboard } from './dashboard.ts';

let database: TestDatabase;
let close: () => void;
beforeEach(() => ({ database, close } = newTestDatabase()));
afterEach(() => close());

const save = (now: Date, changes: Partial<NewOrderRequest> = {}): NewOrderRequest => {
  const order = makeOrder(changes);
  saveNewOrder(database, order, testCashier.staffId, now);
  return order;
};
const hoursAgo = (hours: number): Date => new Date(testNow.getTime() - hours * 3_600_000);

test('an empty restaurant shows zero, not made-up numbers', () => {
  const today = readDashboard(database, 'today', testNow);
  assert.equal(today.cashPaisa, 0);
  assert.equal(today.points.length, 13, '10 am to 10 pm');
  assert.deepEqual(today.mostOrdered, []);
  assert.equal(readDashboard(database, 'week', testNow).points.length, 7);
});

test('cash is payments less refunds, on the right day and hour', () => {
  startShift(database, { shiftId: createUuidV7(testNow), openingPaisa: rupees(0) }, testCashier, hoursAgo(30));
  save(hoursAgo(24), { orderType: 'dine_in' });
  const order = save(testNow);
  save(testNow, { payment: null });
  changeOrder(
    database,
    {
      ...order,
      changeId: createUuidV7(testNow),
      version: 1,
      stage: 'cancelled',
      payment: null,
      refund: { refundId: createUuidV7(testNow), amountPaisa: rupees(1_350) },
      isDeleted: false,
      isReviewed: false,
      reason: 'Test',
    },
    { staff: testManager, manager: null },
    testNow,
  );
  save(testNow);
  const today = readDashboard(database, 'today', testNow);
  assert.equal(today.cashPaisa, rupees(1_350));
  assert.equal(today.points.find((point) => point.cashPaisa > 0)?.startsAt, '2026-12-28T09:00:00.000Z');
  assert.deepEqual(
    today.mostOrdered.map(({ name, quantity }) => [name, quantity]),
    [
      ['Test burger', 4],
      ['Test fries', 2],
    ],
  );
  const week = readDashboard(database, 'week', testNow);
  assert.equal(week.cashPaisa, rupees(2_700));
  assert.equal(week.byType.dine_in, rupees(1_350));
  assert.deepEqual(week.points.map((point) => point.cashPaisa).slice(-2), [rupees(1_350), rupees(1_350)]);
});

test('lists page through all orders once, and search finds the right ones', () => {
  for (let index = 0; index < 45; index += 1) save(hoursAgo(index), { customerPhone: `0300${1_000_000 + index}` });
  save(testNow, { payment: null, stage: 'held' });
  const search: OrderSearch = { text: '', payment: 'all', after: null, limit: 20 };
  const seen = new Set<string>();
  let after: OrderSearch['after'] = null;
  for (let page = 0; page < 4; page += 1) {
    const orders = searchOrders(database, { ...search, after });
    for (const order of orders) seen.add(order.orderId);
    after = orders.at(-1) ?? after;
  }
  assert.equal(seen.size, 46);
  assert.equal(searchOrders(database, { ...search, payment: 'unpaid' }).length, 1);
  assert.equal(searchOrders(database, { ...search, text: '03001000007' }).length, 1);
  assert.equal(searchOrders(database, { ...search, text: 'burger' }).length, 20);
  assert.equal(searchOrders(database, { ...search, text: '%' }).length, 0);
  assert.equal(readOpenOrders(database, 100).length, 46);
  assert.equal(readFinishedOrders(database, '2026-12-28', 10).length, 0);
  const unpaid = countOrders(database, '2026-12-28').find((count) => !count.isPaid);
  assert.deepEqual([unpaid?.stage, unpaid?.orders], ['held', 1]);
});

test('activity pages newest first without repeating a row', () => {
  for (let index = 0; index < 25; index += 1) save(hoursAgo(index));
  const first = readActivity(database, null, 20);
  const second = readActivity(database, first.at(-1) ?? null, 20);
  assert.equal(first.length + second.length, 25);
  assert.match(first[0]?.detail ?? '', /^D1-\d+, Rs 1,350, paid$/);
});
