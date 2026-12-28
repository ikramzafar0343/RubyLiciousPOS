import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'vitest';
import { createUuidV7, rupees, toPaisa } from '@ruby/business-rules';
import { countPrintJobs, findOrder, readDrawerMoney, type OrderView } from '@ruby/desktop-database';
import {
  makeOrder,
  newTestDatabase,
  readRows,
  testCashier,
  testManager,
  testNow,
  type TestDatabase,
} from '../../../test-support/orderFixtures.ts';
import type { Actor } from '../staff/approval.ts';
import { startShift } from '../shifts/shifts.ts';
import { changeOrder } from './changeOrder.ts';
import type { NewOrderRequest } from './newOrderRequest.ts';
import type { OrderChangeRequest } from './orderChangeRequest.ts';
import { saveNewOrder } from './saveNewOrder.ts';

let database: TestDatabase;
let close: () => void;
const shiftId = createUuidV7(testNow);
const cashier: Actor = { staff: testCashier, manager: null };
const approved: Actor = { staff: testCashier, manager: testManager };
const id = (): string => createUuidV7(testNow);

beforeEach(() => {
  ({ database, close } = newTestDatabase());
  startShift(database, { shiftId, openingPaisa: rupees(1_000) }, testCashier, testNow);
});
afterEach(() => close());

function newOrder(changes: Partial<NewOrderRequest> = {}): OrderView {
  const request = makeOrder(changes);
  saveNewOrder(database, request, testCashier.staffId, testNow);
  return read(request.orderId);
}
function read(orderId: string): OrderView {
  const order = findOrder(database, orderId);
  assert.ok(order);
  return order;
}
const request = (order: OrderView, changes: Partial<OrderChangeRequest>): OrderChangeRequest => ({
  changeId: id(),
  orderId: order.orderId,
  version: order.version,
  stage: order.stage,
  orderType: order.orderType,
  tableName: order.tableName,
  customerPhone: order.customerPhone,
  deliveryAddress: order.deliveryAddress,
  lines: order.lines,
  payment: null,
  refund: null,
  isDeleted: false,
  isReviewed: false,
  reason: null,
  ...changes,
});
const change = (
  order: OrderView,
  changes: Partial<OrderChangeRequest>,
  actor = cashier,
  isOnline = false,
): OrderView => {
  changeOrder(database, request(order, changes), actor, testNow, isOnline);
  return read(order.orderId);
};
const cash = (amount: number) => ({
  paymentId: id(),
  method: 'cash' as const,
  amountPaisa: rupees(amount),
  tenderedPaisa: rupees(amount),
  reference: null,
});
const refund = (amount: number) => ({ refundId: id(), amountPaisa: rupees(amount) });
const total = (table: string): unknown => readRows(database, `SELECT count(*) AS total FROM ${table}`)[0]?.['total'];

test('a cashier moves an order through the kitchen, and a skipped stage is refused', () => {
  let order = newOrder({ stage: 'held' });
  assert.throws(() => change(order, { stage: 'completed' }), { code: 'stageMoveNotAllowed' });
  for (const stage of ['kitchen', 'ready', 'completed'] as const) order = change(order, { stage });
  assert.equal(order.stage, 'completed');
  assert.equal(order.version, 4);
  assert.equal(order.editedAt, null);
  assert.equal(total('order_changes'), 3);
});

test('a second tap saves the change once, and an old screen cannot overwrite a newer change', () => {
  const order = newOrder({ stage: 'held' });
  const move = request(order, { stage: 'kitchen' });
  assert.equal(changeOrder(database, move, cashier, testNow).alreadySaved, false);
  assert.equal(changeOrder(database, move, cashier, testNow).alreadySaved, true);
  assert.throws(() => changeOrder(database, { ...move, reason: 'x' }, cashier, testNow), { code: 'changeIdReused' });
  assert.throws(() => change(order, { stage: 'cancelled', reason: 'x' }), { code: 'orderChangedMeanwhile' });
  assert.equal(total('order_changes'), 1);
});

test('an unpaid order is edited by a cashier, and paid later into the open shift', () => {
  const order = newOrder({ payment: null });
  const jobs = countPrintJobs(database).waiting;
  const [first] = order.lines;
  assert.ok(first);
  const edited = change(order, { lines: [first] });
  assert.equal(edited.totalPaisa, rupees(1_100));
  assert.ok(edited.editedAt);
  assert.equal(countPrintJobs(database).waiting, jobs + 1, 'the kitchen gets a new ticket');
  assert.throws(() => change(edited, { payment: cash(1_000) }), { code: 'moneyDoesNotMatch' });
  const paid = change(edited, { payment: cash(1_100) });
  assert.equal(paid.keptPaisa, rupees(1_100));
  assert.equal(readDrawerMoney(database, shiftId).takenPaisa, rupees(1_100));
});

test('a paid order needs a manager, a reason and the exact money', () => {
  const order = newOrder();
  const [first] = order.lines;
  assert.ok(first);
  assert.throws(() => change(order, { lines: [first], reason: 'Wrong item' }), { code: 'moneyDoesNotMatch' });
  assert.throws(() => change(order, { lines: [first], refund: refund(250) }), { code: 'reasonMissing' });
  const wanted = { lines: [first], refund: refund(250), reason: 'Wrong item' };
  assert.throws(() => change(order, wanted), { code: 'managerNeeded' });
  assert.equal(read(order.orderId).version, 1, 'nothing changed before the approval');
  const changed = change(order, wanted, approved);
  assert.equal(changed.keptPaisa, rupees(1_100));
  assert.equal(readDrawerMoney(database, shiftId).refundedPaisa, rupees(250));
  const [approval] = readRows(database, 'SELECT action, approved_by, asked_by FROM approvals');
  assert.deepEqual(
    { ...approval },
    {
      action: 'refund',
      approved_by: testManager.staffId,
      asked_by: testCashier.staffId,
    },
  );
});

test('cancelling a paid order gives all the money back', () => {
  const order = newOrder();
  const wanted = { stage: 'cancelled' as const, reason: 'Customer left' };
  assert.throws(() => change(order, wanted, approved), { code: 'refundIncomplete' });
  assert.throws(() => change(order, { ...wanted, refund: refund(2_000) }, approved), { code: 'refundTooLarge' });
  const cancelled = change(order, { ...wanted, refund: refund(1_350) }, approved);
  assert.equal(cancelled.stage, 'cancelled');
  assert.equal(cancelled.keptPaisa, 0);
  assert.throws(() => change(cancelled, { stage: 'held' }, approved), { code: 'stageMoveNotAllowed' });
});

test('a deleted order leaves the lists but every record stays', () => {
  const order = newOrder();
  changeOrder(
    database,
    request(order, { isDeleted: true, refund: refund(1_350), reason: 'Made by mistake' }),
    approved,
    testNow,
  );
  assert.equal(findOrder(database, order.orderId), undefined);
  assert.equal(total('orders'), 1);
  assert.equal(total('payments'), 1);
  assert.equal(total('refunds'), 1);
  assert.throws(() => database.prepare('DELETE FROM refunds').run(), /cannot be deleted/);
  assert.throws(() => database.prepare("UPDATE order_changes SET reason = 'x'").run(), /cannot be changed/);
});

test('money needs an open shift, and a failed change leaves nothing behind', () => {
  const order = newOrder({ payment: null });
  database
    .prepare('UPDATE shifts SET closed_by = ?, closed_at = ?, counted_paisa = 0, expected_paisa = 0')
    .run(testCashier.staffId, testNow.toISOString());
  assert.throws(() => change(order, { payment: cash(1_350) }), { code: 'shiftNotOpen' });
  assert.equal(total('order_changes'), 0);
  assert.equal(read(order.orderId).version, 1);
});

test('without internet an order of another counter can move and be paid, but not edited', () => {
  const order = newOrder({ payment: null });
  database.prepare('PRAGMA foreign_keys = OFF').run();
  database.prepare('UPDATE orders SET source_device_id = ?').run('01900000-0000-7000-8000-0000000000d2');
  const [first] = order.lines;
  assert.ok(first);
  const edit = { lines: [first] };
  assert.throws(() => change(order, edit), { code: 'needsInternet' });
  assert.throws(() => change(order, { stage: 'cancelled', reason: 'x' }), { code: 'needsInternet' });
  const ready = change(order, { stage: 'ready' });
  const paid = change(ready, { payment: cash(1_350) });
  assert.equal(paid.keptPaisa, rupees(1_350));
  const unpaid = change(paid, { refund: refund(1_350), reason: 'x' }, approved, true);
  changeOrder(database, request(unpaid, edit), cashier, testNow, true);
  assert.equal(read(order.orderId).totalPaisa, rupees(1_100));
});

test('printing follows the printer choices, and copies are numbered', () => {
  database.prepare('UPDATE counter_settings SET prints_kitchen_ticket = 0').run();
  const order = newOrder();
  assert.equal(countPrintJobs(database).waiting, 1);
  database.prepare('UPDATE counter_settings SET prints_kitchen_ticket = 1').run();
  const [first] = order.lines;
  assert.ok(first);
  const more = { ...first, quantity: 3 };
  const edited = change(order, { lines: [more], refund: null, payment: cash(300), reason: 'One more' }, approved);
  assert.equal(edited.keptPaisa, toPaisa(rupees(1_650)));
  assert.deepEqual(
    readRows(database, 'SELECT document, copy_number FROM print_jobs ORDER BY rowid').map((row) => ({ ...row })),
    [
      { document: 'receipt', copy_number: 1 },
      { document: 'kitchen_ticket', copy_number: 1 },
      { document: 'receipt', copy_number: 1 },
    ],
  );
});

test('the kitchen is told what to add and what to stop, and only while it can', () => {
  const tickets = (): unknown[] =>
    readRows(database, "SELECT content FROM print_jobs WHERE document = 'kitchen_ticket' ORDER BY rowid").map((row) =>
      (JSON.parse(String(row['content'])) as Array<Record<string, unknown>>).map(
        ({ change: what, quantity, name }) => `${String(what)} ${String(quantity)} ${String(name)}`,
      ),
    );
  const order = newOrder({ payment: null });
  const [burger, fries] = order.lines;
  assert.ok(burger && fries);
  const edited = change(order, { lines: [{ ...burger, quantity: 3 }] });
  change(edited, { stage: 'cancelled', reason: 'Left' }, approved);
  assert.deepEqual(tickets(), [
    ['null 2 Test burger', 'null 1 Test fries'],
    ['add 1 Test burger', 'cancel 1 Test fries'],
    ['cancel 3 Test burger'],
  ]);
  const ready = change(newOrder({ payment: null }), { stage: 'ready' });
  change(ready, { stage: 'cancelled', reason: 'Left' }, approved);
  assert.equal(tickets().length, 4, 'cooked food needs no ticket');
});

test('without a chosen printer nothing waits to be printed', () => {
  database.prepare('UPDATE counter_settings SET printer_name = NULL').run();
  newOrder();
  assert.equal(countPrintJobs(database).waiting, 0);
});
