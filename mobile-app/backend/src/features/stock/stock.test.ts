import assert from 'node:assert/strict';
import { createUuidV7 } from '@ruby/business-rules';
import { applyStock, write } from '@ruby/mobile-database';
import { testNow } from '@ruby/orders/test-support';
import { afterEach, beforeEach, test } from 'vitest';
import { cashier, manager, TestPhone } from '../../../test-support/testPhone.ts';

let phone: TestPhone;
beforeEach(async () => {
  phone = await TestPhone.selling(manager);
});
afterEach(() => phone.close());

const stockItemId = createUuidV7(testNow);
const item = { stockItemId, name: 'Buns', unit: 'packs', reorderBelow: 5_000, amount: 12_000 };
const newId = (): string => createUuidV7(testNow);
const amountNow = async (): Promise<number | undefined> => (await phone.do('readStock', null))[0]?.amount;
const readKinds = () => phone.read(async (tables) => (await tables.all('outbox')).map(({ entry }) => entry.kind));

test('stock is the sum of saved movements, and a repeated step counts once', async () => {
  await phone.do('saveStock', { item, manager: null });
  const step = { movementId: newId(), stockItemId, changeAmount: -2_500, manager: null };
  await phone.do('moveStock', step);
  await phone.do('moveStock', step);
  assert.equal(await amountNow(), 9_500);
  await phone.do('saveStock', { item: { ...item, amount: 4_000 }, manager: null });
  assert.equal(await amountNow(), 4_000);
  const tooMuch = { ...step, movementId: newId(), changeAmount: -4_001 };
  assert.equal(await phone.fails('moveStock', tooMuch), 'stockTooLow');
  const movements = await phone.read((tables) => tables.all('stockMovements'));
  assert.equal(
    movements.reduce((sum, { changeAmount }) => sum + changeAmount, 0),
    4_000,
  );
  // The item is sent once, because only its amount changed later.
  const kinds = await readKinds();
  assert.equal(kinds.filter((kind) => kind === 'stockItemSaved').length, 1);
  assert.equal(kinds.filter((kind) => kind === 'stockMoved').length, 3);
});

test('a cashier needs a manager for stock, and each approval is saved', async () => {
  await phone.do('signIn', cashier);
  assert.equal(await phone.fails('saveStock', { item, manager: null }), 'managerNeeded');
  assert.equal(await phone.fails('saveStock', { item, manager: { ...manager, pin: '111111' } }), 'pinWrong');
  assert.equal((await phone.do('readStock', null)).length, 0);
  await phone.do('saveStock', { item, manager });
  assert.equal((await phone.read((tables) => tables.all('approvals'))).length, 1);
});

test('two items cannot share a name, and a removed item can come back with its amount', async () => {
  await phone.do('saveStock', { item, manager: null });
  const other = { ...item, stockItemId: newId(), name: 'buns' };
  assert.equal(await phone.fails('saveStock', { item: other, manager: null }), 'nameUsed');
  await phone.do('deleteStock', { stockItemId, manager: null });
  assert.equal((await phone.do('readStock', null)).length, 0);
  await phone.do('saveStock', { item, manager: null });
  assert.equal(await amountNow(), 12_000);
});

test('stock of other devices is added to what is here, also when its movements arrive first', async () => {
  const movedAt = testNow.toISOString();
  const movement = { movementId: newId(), stockItemId, changeAmount: 7_000, staffId: manager.staffId, movedAt };
  const details = { stockItemId, name: 'Buns', unit: 'packs', reorderBelow: 5_000, isRemoved: false, version: 3 };
  const { database } = phone.app;
  await write(database, (tables) => applyStock(tables, [], [movement]));
  assert.equal(await amountNow(), undefined);
  await write(database, (tables) => applyStock(tables, [details], [movement]));
  assert.equal(await amountNow(), 7_000);
  await phone.do('moveStock', { movementId: newId(), stockItemId, changeAmount: 1_000, manager: null });
  await write(database, (tables) => applyStock(tables, [{ ...details, name: 'Buns large' }], [movement]));
  assert.deepEqual(await phone.do('readStock', null), [
    { stockItemId, name: 'Buns large', unit: 'packs', reorderBelow: 5_000, amount: 8_000 },
  ]);
});
