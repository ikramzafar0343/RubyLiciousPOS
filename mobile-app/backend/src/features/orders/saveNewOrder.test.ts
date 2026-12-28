import assert from 'node:assert/strict';
import { rupees } from '@ruby/business-rules';
import { makeOrder } from '@ruby/orders/test-support';
import { afterEach, beforeEach, test, vi } from 'vitest';
import { cashier, manager, TestPhone } from '../../../test-support/testPhone.ts';

let phone: TestPhone;
beforeEach(async () => {
  phone = await TestPhone.selling();
});
afterEach(async () => {
  vi.restoreAllMocks();
  await phone.close();
});

const counts = () =>
  phone.read(async (tables) => ({
    orders: (await tables.all('orders')).length,
    outbox: (await tables.all('outbox')).map(({ sequence, entry }) => [sequence, entry.kind]),
    activity: (await tables.all('activity')).filter(({ action }) => action === 'orderCreated').length,
    numbers: await tables.setting('orderNumbers'),
    cart: await tables.setting('cart'),
  }));

test('a sale without internet is saved whole, and is still there after the app is closed at once', async () => {
  await phone.do('saveCart', { cart: { lines: ['anything'] } });
  const order = makeOrder();
  const saved = await phone.do('saveOrder', order);
  assert.deepEqual(saved, { orderNumber: 'M1-001', totalPaisa: rupees(1_350), alreadySaved: false });
  await phone.reopen();
  assert.deepEqual(await counts(), {
    orders: 1,
    outbox: [
      [1, 'shiftStarted'],
      [2, 'orderCreated'],
    ],
    activity: 1,
    numbers: { '2026-12-28': 1 },
    cart: null,
  });
  await phone.do('signIn', cashier);
  const view = await phone.do('readOrder', { orderId: order.orderId });
  assert.deepEqual(view.lines, order.lines);
  assert.deepEqual([view.keptPaisa, view.isFromHere, view.isWaitingToSync], [rupees(1_350), true, true]);
  const receipt = await phone.do('readReceipt', { orderId: order.orderId });
  assert.equal(receipt.staffName, 'Test cashier');
  assert.deepEqual(receipt.payments, [{ method: 'cash', amountPaisa: rupees(1_350), tenderedPaisa: rupees(1_500) }]);
});

test('the same order ten times at once is saved once, and different details are refused', async () => {
  const order = makeOrder();
  const answers = await Promise.all(Array.from({ length: 10 }, () => phone.do('saveOrder', order)));
  assert.deepEqual(new Set(answers.map(({ orderNumber }) => orderNumber)), new Set(['M1-001']));
  assert.equal(answers.filter(({ alreadySaved }) => !alreadySaved).length, 1);
  assert.equal(await phone.fails('saveOrder', { ...order, customerName: 'Somebody else' }), 'orderIdReused');
  assert.equal((await counts()).orders, 1);
});

test('when the storage is full nothing of the order is saved, the cart stays and the screen says so', async () => {
  const cart = { lines: ['two burgers'] };
  await phone.do('saveCart', { cart });
  const before = await counts();
  // Fails on the last table, after the order, the payment and the sync entry were already written.
  const add = Reflect.get(IDBObjectStore.prototype, 'add') as (value: unknown) => IDBRequest<IDBValidKey>;
  vi.spyOn(IDBObjectStore.prototype, 'add').mockImplementation(function (this: IDBObjectStore, value: unknown) {
    if (this.name === 'activity') throw new DOMException('No space', 'QuotaExceededError');
    return add.call(this, value);
  });
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const order = makeOrder();
  const answer = await phone.ask('saveOrder', order);
  assert.ok(!answer.ok);
  assert.deepEqual([answer.code, answer.message.startsWith('Not saved')], ['storageFull', true]);
  assert.deepEqual(await counts(), before);
  vi.restoreAllMocks();
  assert.equal((await phone.do('saveOrder', order)).orderNumber, 'M1-001', 'no number was lost');
});

test('numbers start again on a new business day, which begins at 4 in the morning', async () => {
  phone.time = new Date('2026-12-28T22:59:00.000Z');
  await phone.do('signIn', cashier);
  assert.equal((await phone.do('saveOrder', makeOrder())).orderNumber, 'M1-001');
  assert.equal((await phone.do('saveOrder', makeOrder())).orderNumber, 'M1-002');
  phone.wait(61);
  assert.equal((await phone.do('saveOrder', makeOrder())).orderNumber, 'M1-001');
});

test('nobody sells without a PIN or without a shift, and wrong money is refused', async () => {
  await phone.do('signOut', null);
  assert.equal(await phone.fails('saveOrder', makeOrder()), 'notSignedIn');
  await phone.do('signIn', manager);
  const { payment } = makeOrder();
  assert.ok(payment);
  const tooLittle = { ...payment, tenderedPaisa: rupees(100) };
  assert.ok(await phone.fails('saveOrder', makeOrder({ payment: tooLittle })));
  assert.equal((await counts()).orders, 0);
  await phone.close();
  phone = await TestPhone.ready();
  await phone.do('signIn', cashier);
  assert.equal(await phone.fails('saveOrder', makeOrder()), 'shiftNotOpen');
});
