import assert from 'node:assert/strict';
import { maximumOrderLines, rupees, toPaisa } from '@ruby/business-rules';
import type { MenuItem, OrderView } from '@ruby/desktop-backend/bridge';
import { test } from 'vitest';
import {
  addLine,
  areLinesLocked,
  cartTotals,
  cashPayment,
  changeQuantity,
  chooseNextSauce,
  dueOf,
  isCart,
  maximumQuantity,
  newCart,
  newLine,
  openOrder,
  toNewOrder,
  type CartLine,
} from './cart';

const burger: MenuItem = {
  menuItemId: '01900000-0000-7000-8000-00000000000a',
  category: 'Burgers',
  heading: 'Test',
  name: 'Test burger',
  picture: 'zinger',
  sizeSet: 'singleMeal',
  sauces: ['Chipotle', 'Garlic'],
  isOnSale: true,
  prices: [rupees(400), null],
};
const lineOf = (sizeIndex = 0): CartLine => {
  const line = newLine(burger, sizeIndex);
  assert.ok(line);
  return line;
};

test('the same dish is counted up, and another sauce is a line of its own', () => {
  const once = addLine([], lineOf());
  const twice = addLine(once, lineOf());
  assert.deepEqual([twice.length, twice[0]?.quantity], [1, 2]);
  const [line] = twice;
  assert.ok(line);
  const garlic = chooseNextSauce(twice, line.lineId);
  assert.equal(garlic[0]?.note, 'Garlic sauce');
  assert.equal(addLine(garlic, lineOf()).length, 2);
  assert.equal(chooseNextSauce(garlic, line.lineId)[0]?.note, 'Chipotle sauce');
});

test('a size without a price cannot be sold', () => {
  assert.equal(newLine(burger, 1), null);
  assert.equal(newLine(burger, 7), null);
});

test('one less than one removes the line, and amounts and lines have a limit', () => {
  const [line] = addLine([], lineOf());
  assert.ok(line);
  assert.deepEqual(changeQuantity([line], line.lineId, -1), []);
  assert.equal(changeQuantity([line], line.lineId, 5_000)[0]?.quantity, maximumQuantity);
  const full = Array.from({ length: maximumOrderLines }, (_, index) => ({ ...lineOf(), itemName: `Dish ${index}` }));
  const other = { ...lineOf(), menuItemId: '01900000-0000-7000-8000-00000000000b' };
  assert.equal(addLine(full, other), full);
});

test('a new order has the total of its lines and keeps its IDs on every try', () => {
  const cart = {
    ...newCart(),
    lines: changeQuantity(addLine([], lineOf()), '', 1),
    orderType: 'dine_in',
    place: ' 4 ',
  } as const;
  assert.equal(cartTotals(newCart()), null);
  assert.equal(dueOf(cart), rupees(400));
  const payment = cashPayment(cart, rupees(500));
  const order = toNewOrder(cart, 'kitchen', payment);
  assert.deepEqual(toNewOrder(cart, 'kitchen', cashPayment(cart, rupees(500))), order);
  assert.deepEqual([order.tableName, order.deliveryAddress, order.customerPhone], ['4', null, null]);
  assert.deepEqual([payment.amountPaisa, payment.tenderedPaisa], [rupees(400), rupees(500)]);
  assert.equal(
    order.lines.some((line) => 'picture' in line),
    false,
    'only the fields of a sale are sent',
  );
});

test('an opened order asks only for the rest, and its items are locked once the kitchen has it', () => {
  const zero = toPaisa(0);
  const order: OrderView = {
    ...toNewOrder({ ...newCart(), lines: [lineOf()] }, 'kitchen', null),
    orderNumber: 'D1-001',
    businessDate: '2026-12-28',
    createdAt: '2026-12-28T09:00:00.000Z',
    totalPaisa: rupees(400),
    keptPaisa: rupees(150),
    refundedPaisa: zero,
    version: 1,
    editedAt: null,
    isFromHere: true,
    reviewReason: null,
    cloudVersion: 1,
    isWaitingToSync: false,
  };
  const cart = openOrder(order, () => undefined);
  assert.equal(cart.orderId, order.orderId);
  assert.equal(dueOf(cart), rupees(250));
  assert.equal(areLinesLocked(cart), true);
  assert.equal(areLinesLocked(openOrder({ ...order, stage: 'held' }, () => undefined)), false);
  assert.equal(cart.lines[0]?.picture, null, 'a dish that is no longer on the menu can still be paid');
});

test('a kept cart of another form is not used', () => {
  assert.equal(isCart(newCart()), true);
  for (const other of [null, 'cart', {}, { format: 2, lines: [] }, { format: 1 }]) assert.equal(isCart(other), false);
});
