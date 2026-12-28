import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'vitest';
import { createUuidV7, expectedInDrawer, rupees } from '@ruby/business-rules';
import { findOpenShift, readCashMovements, readDrawerMoney } from '@ruby/desktop-database';
import {
  makeOrder,
  newTestDatabase,
  readRows,
  testCashier,
  testManager,
  testNow,
  type TestDatabase,
} from '../../../test-support/orderFixtures.ts';
import { saveNewOrder } from '../orders/saveNewOrder.ts';
import { endShift, moveCash, startShift } from './shifts.ts';

let database: TestDatabase;
let close: () => void;
const approved = { staff: testCashier, manager: testManager };
const shiftId = createUuidV7(testNow);
beforeEach(() => ({ database, close } = newTestDatabase()));
afterEach(() => close());

const start = (id = shiftId): void =>
  startShift(database, { shiftId: id, openingPaisa: rupees(5_000) }, testCashier, testNow);
const move = (direction: 'in' | 'out', amount: number, movementId = createUuidV7(testNow)): void =>
  moveCash(database, { movementId, direction, amountPaisa: rupees(amount), reason: 'Milk' }, approved, testNow);

test('only one shift is open at a time, and a second tap changes nothing', () => {
  assert.throws(() => move('in', 100), { code: 'shiftNotOpen' });
  start();
  start();
  assert.throws(() => start(createUuidV7(testNow)), { code: 'shiftAlreadyOpen' });
  assert.equal(findOpenShift(database)?.openedByName, 'Test cashier');
});

test('the drawer follows cash sales and cash moved in and out', () => {
  start();
  saveNewOrder(database, makeOrder(), testCashier.staffId, testNow);
  const movementId = createUuidV7(testNow);
  move('in', 500, movementId);
  move('in', 500, movementId);
  move('out', 850);
  assert.equal(expectedInDrawer(readDrawerMoney(database, shiftId)), rupees(5_000 + 1_350 + 500 - 850));
  assert.equal(readCashMovements(database, shiftId).length, 2);
  const alone = { staff: testCashier, manager: null };
  const small = { movementId: createUuidV7(testNow), direction: 'in' as const, amountPaisa: rupees(1), reason: 'x' };
  assert.throws(() => moveCash(database, small, alone, testNow), { code: 'managerNeeded' });
  assert.throws(() => move('out', 6_001), { code: 'drawerTooLow' });
  assert.equal(readCashMovements(database, shiftId).length, 2);
});

test('closing saves the count and the difference, and the closed shift cannot change', () => {
  start();
  const { differencePaisa } = endShift(database, { shiftId, countedPaisa: rupees(4_980) }, testCashier, testNow);
  assert.equal(differencePaisa, rupees(-20));
  assert.equal(findOpenShift(database), undefined);
  assert.throws(() => endShift(database, { shiftId, countedPaisa: rupees(1) }, testCashier, testNow), {
    code: 'shiftNotOpen',
  });
  assert.throws(() => database.prepare('UPDATE shifts SET counted_paisa = 1').run());
  const [last] = readRows(database, 'SELECT detail FROM activity_log ORDER BY rowid DESC LIMIT 1');
  assert.equal(last?.['detail'], 'counted Rs 4,980, short by Rs 20');
});
