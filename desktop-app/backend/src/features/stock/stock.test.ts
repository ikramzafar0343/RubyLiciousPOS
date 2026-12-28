import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'vitest';
import { createUuidV7 } from '@ruby/business-rules';
import { readStock } from '@ruby/desktop-database';
import {
  newTestDatabase,
  readRows,
  testCashier,
  testManager,
  testNow,
  type TestDatabase,
} from '../../../test-support/orderFixtures.ts';
import { deleteStock, moveStock, saveStock } from './stock.ts';

let database: TestDatabase;
let close: () => void;
beforeEach(() => ({ database, close } = newTestDatabase()));
afterEach(() => close());

const manager = { staff: testManager, manager: null };
const item = { stockItemId: createUuidV7(testNow), name: 'Buns', unit: 'packs', reorderBelow: 5_000, amount: 12_000 };

test('stock is the sum of saved movements, and a repeated step counts once', () => {
  saveStock(database, item, manager, testNow);
  const step = { movementId: createUuidV7(testNow), stockItemId: item.stockItemId, changeAmount: -2_500 };
  moveStock(database, step, manager, testNow);
  moveStock(database, step, manager, testNow);
  assert.equal(readStock(database)[0]?.amount, 9_500);
  saveStock(database, { ...item, amount: 4_000 }, manager, testNow);
  assert.equal(readStock(database)[0]?.amount, 4_000);
  assert.throws(
    () => moveStock(database, { ...step, movementId: createUuidV7(testNow), changeAmount: -4_001 }, manager, testNow),
    { code: 'stockTooLow' },
  );
  assert.throws(() => database.prepare('DELETE FROM stock_movements').run(), /cannot be deleted/);
});

test('a cashier needs a manager for stock, and each approval is saved', () => {
  assert.throws(() => saveStock(database, item, { staff: testCashier, manager: null }, testNow), {
    code: 'managerNeeded',
  });
  assert.equal(readStock(database).length, 0);
  saveStock(database, item, { staff: testCashier, manager: testManager }, testNow);
  assert.equal(readRows(database, 'SELECT approval_id FROM approvals').length, 1);
});

test('two items cannot share a name, and a removed item leaves the list', () => {
  saveStock(database, item, manager, testNow);
  const other = { ...item, stockItemId: createUuidV7(testNow), name: 'buns' };
  assert.throws(() => saveStock(database, other, manager, testNow), { code: 'nameUsed' });
  deleteStock(database, item.stockItemId, manager, testNow);
  assert.equal(readStock(database).length, 0);
  saveStock(database, other, manager, testNow);
  assert.equal(readStock(database).length, 1);
});
