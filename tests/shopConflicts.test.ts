import assert from 'node:assert/strict';
import { rupees } from '@ruby/business-rules';
import { testCashier, testManager } from '@ruby/desktop-backend/test-support';
import {
  deleteProduct,
  deleteStock,
  endShift,
  moveCash,
  moveStock,
  readReview,
  savePicture,
  saveProduct,
  saveStock,
  settleReview,
} from '@ruby/desktop-backend/test-support/actions';
import {
  findMenuItem,
  findOpenShift,
  readMenu,
  readMenuPicture,
  readStock,
  type MenuItem,
} from '@ruby/desktop-database';
import { afterEach, beforeEach, test } from 'vitest';
import type { Counter } from './support/shop.ts';
import { approved, cashier, manager, newId, TwoCounters } from './support/twoCounters.ts';

let two: TwoCounters;
let first: Counter;
let second: Counter;
beforeEach(async () => {
  two = await TwoCounters.open();
  ({ first, second } = two);
});
afterEach(() => two.close());

const product = (name: string): MenuItem => ({
  menuItemId: newId(),
  category: 'Burgers',
  heading: 'Chicken',
  name,
  picture: 'zinger',
  sizeSet: 'singleMeal',
  sauces: ['Chipotle'],
  isOnSale: true,
  prices: [rupees(500), null],
});
const save = (counter: Counter, item: MenuItem): void => saveProduct(counter.database, item, testManager, new Date());
const names = (counter: Counter): string[] => readMenu(counter.database).map((item) => item.name);

test('the menu is the same on both: a new product, its photo, a new price and a removed product', async () => {
  const image = new Uint8Array(20_000);
  image.set(new TextEncoder().encode('RIFF1234WEBP'));
  const picture = savePicture(first.database, image, testManager, new Date());
  const item = { ...product('New burger'), picture };
  save(first, item);
  await two.syncAll();
  assert.deepEqual(findMenuItem(second.database, item.menuItemId), item);
  assert.deepEqual(new Uint8Array(readMenuPicture(second.database, picture) ?? []), image);

  save(second, { ...item, prices: [rupees(550), rupees(900)] });
  await two.syncAll();
  assert.deepEqual(findMenuItem(first.database, item.menuItemId)?.prices, [rupees(550), rupees(900)]);
  deleteProduct(first.database, item.menuItemId, testManager, new Date());
  await two.syncAll();
  assert.equal(findMenuItem(second.database, item.menuItemId), undefined);
  assert.deepEqual(names(first), names(second));
});

test('the same product edited on both: the second edit waits, and a manager may use it or not', async () => {
  const [zinger] = readMenu(first.database).filter((item) => item.name === 'Zinger Burger');
  assert.ok(zinger);
  for (const isMineUsed of [false, true]) {
    save(first, { ...zinger, prices: [rupees(601), null] });
    save(second, { ...zinger, prices: [rupees(602), null] });
    save(second, { ...zinger, prices: [rupees(603), null] });
    await two.syncAll();
    assert.equal(findMenuItem(second.database, zinger.menuItemId)?.prices[0], rupees(601));
    const { items } = readReview(second.database);
    assert.equal(items.length, 1);
    const [item] = items;
    assert.ok(item?.kind === 'menuItem');
    assert.deepEqual([item.mine?.prices[0], item.other?.prices[0]], [rupees(603), rupees(601)]);
    assert.throws(() => settleReview(second.database, item.mutationId, isMineUsed, testCashier, new Date()), {
      code: 'staffNotAllowed',
    });
    settleReview(second.database, item.mutationId, isMineUsed, testManager, new Date());
    await two.syncAll();
    for (const counter of [first, second]) {
      const price: number | null | undefined = findMenuItem(counter.database, zinger.menuItemId)?.prices[0];
      assert.equal(price, isMineUsed ? rupees(603) : rupees(601));
      assert.equal(readReview(counter.database).items.length, 0);
      assert.equal(counter.status().needsReview, 0);
    }
  }
});

test('two new products with one name are both kept, and the second gets a number', async () => {
  save(first, product('Cola'));
  save(second, product('cola'));
  await two.syncAll();
  await two.syncAll();
  const colas = [first, second].map((counter) =>
    names(counter)
      .filter((name) => /^cola/i.test(name))
      .sort(),
  );
  assert.deepEqual(colas[0], ['Cola', 'cola (2)']);
  assert.deepEqual(colas[1], colas[0]);
});

test('stock counted on both: every movement counts, also below zero', async () => {
  const item = { stockItemId: newId(), name: 'Buns', unit: 'packs', reorderBelow: 1_000, amount: 5_000 };
  saveStock(first.database, item, approved, new Date());
  await two.syncAll();
  const { stockItemId } = item;
  for (const counter of [first, second]) {
    moveStock(counter.database, { movementId: newId(), stockItemId, changeAmount: -4_000 }, approved, new Date());
  }
  await two.syncAll();
  for (const counter of [first, second]) assert.equal(readStock(counter.database)[0]?.amount, -3_000);
  moveStock(second.database, { movementId: newId(), stockItemId, changeAmount: 1_000 }, manager, new Date());
  await two.syncAll();
  assert.equal(readStock(first.database)[0]?.amount, -2_000);
  deleteStock(first.database, stockItemId, manager, new Date());
  await two.syncAll();
  assert.equal(readStock(second.database).length, 0);
});

test('a shift with its cash reaches the cloud, and stays on its own counter', async () => {
  first.sell(1);
  const shiftId = findOpenShift(first.database)?.shiftId ?? '';
  const taken = { movementId: newId(), direction: 'out' as const, amountPaisa: rupees(200), reason: 'Milk' };
  assert.throws(() => moveCash(first.database, taken, cashier, new Date()), { code: 'managerNeeded' });
  moveCash(first.database, taken, approved, new Date());
  endShift(first.database, { shiftId, countedPaisa: rupees(6_100) }, testCashier, new Date());
  await two.syncAll();
  const shifts = await two.shop.cloud.rows(
    `SELECT opening_paisa::integer AS opening, counted_paisa::integer AS counted, expected_paisa::integer AS expected,
       (SELECT sum(amount_paisa)::integer FROM cash_movements m WHERE m.shift_id = s.shift_id) AS taken,
       (SELECT sum(amount_paisa)::integer FROM payments p WHERE p.shift_id = s.shift_id) AS sales
     FROM shifts s WHERE closed_at IS NOT NULL`,
  );
  assert.deepEqual(shifts, [
    {
      opening: rupees(5_000),
      counted: rupees(6_100),
      expected: rupees(6_150),
      taken: rupees(200),
      sales: rupees(1_350),
    },
  ]);
  assert.equal(second.rows('SELECT 1 FROM shifts').length, 1);
  assert.deepEqual(
    [first, second].map((counter) => counter.status().needsReview),
    [0, 0],
  );
});
