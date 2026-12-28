import assert from 'node:assert/strict';
import { createUuidV7, rupees } from '@ruby/business-rules';
import type { NewOrderRequest } from '@ruby/orders';
import { makeOrder, testNow } from '@ruby/orders/test-support';
import { afterEach, beforeEach, test } from 'vitest';
import type { ActivityRow } from '../../bridge/index.ts';
import { cashier, manager, TestPhone } from '../../../test-support/testPhone.ts';

let phone: TestPhone;
beforeEach(async () => {
  phone = await TestPhone.selling(manager);
});
afterEach(() => phone.close());

const hourMs = 3_600_000;
async function sellAt(hoursAgo: number, changes: Partial<NewOrderRequest> = {}): Promise<NewOrderRequest> {
  phone.time = new Date(testNow.getTime() - hoursAgo * hourMs);
  // The person was away for hours in between.
  await phone.do('signIn', manager);
  const order = makeOrder(changes);
  await phone.do('saveOrder', order);
  return order;
}

test('an empty phone shows zero, not made-up numbers', async () => {
  const today = await phone.do('readDashboard', { period: 'today' });
  assert.equal(today.cashPaisa, 0);
  assert.equal(today.points.length, 13, '10 am to 10 pm');
  assert.deepEqual([today.mostOrdered, today.counts], [[], []]);
  assert.equal((await phone.do('readDashboard', { period: 'week' })).points.length, 7);
});

test('cash is payments less refunds, on the right day and hour, as on the counter', async () => {
  await sellAt(24, { orderType: 'dine_in' });
  const order = await sellAt(0);
  await sellAt(0, { payment: null });
  const change = {
    ...order,
    changeId: createUuidV7(testNow),
    version: 1,
    stage: 'cancelled' as const,
    payment: null,
    refund: { refundId: createUuidV7(testNow), amountPaisa: rupees(1_350) },
    isDeleted: false,
    isReviewed: false,
    reason: 'Test',
  };
  await phone.do('changeOrder', { change, manager: null });
  await sellAt(0);
  const today = await phone.do('readDashboard', { period: 'today' });
  assert.equal(today.cashPaisa, rupees(1_350));
  assert.equal(today.points.find((point) => point.cashPaisa > 0)?.startsAt, '2026-12-28T09:00:00.000Z');
  assert.deepEqual(
    today.mostOrdered.map(({ name, quantity }) => [name, quantity]),
    [
      ['Test burger', 4],
      ['Test fries', 2],
    ],
  );
  const unpaid = today.counts.filter((count) => count.stage !== 'cancelled' && !count.isPaid);
  assert.deepEqual(
    unpaid.map(({ orders, totalPaisa, keptPaisa }) => [orders, totalPaisa - keptPaisa]),
    [[1, rupees(1_350)]],
  );
  const week = await phone.do('readDashboard', { period: 'week' });
  assert.equal(week.cashPaisa, rupees(2_700));
  assert.equal(week.byType.dine_in, rupees(1_350));
  assert.deepEqual(week.points.map((point) => point.cashPaisa).slice(-2), [rupees(1_350), rupees(1_350)]);
});

test('activity pages newest first without repeating a row, also when many have the same instant', async () => {
  for (let index = 0; index < 25; index += 1) await phone.do('saveOrder', makeOrder());
  const seen = new Set<string>();
  let after: ActivityRow | null = null;
  for (let page = 0; page < 4; page += 1) {
    const rows: readonly ActivityRow[] = await phone.do('readActivity', { after });
    for (const { activityId } of rows) seen.add(activityId);
    after = rows.at(-1) ?? after;
  }
  const saved = await phone.read((tables) => tables.all('activity'));
  assert.equal(seen.size, saved.length);
  phone.time = new Date(testNow.getTime() + 1_000);
  await phone.do('saveOrder', makeOrder());
  const [first] = await phone.do('readActivity', { after: null });
  assert.equal(first?.staffName, 'Test manager');
  assert.match(first.detail, /^M1-\d+, Rs 1,350, paid$/);
});

test('a cashier sees no reports, no activity, and cannot change the receipt', async () => {
  await phone.do('signIn', cashier);
  assert.equal(await phone.fails('readDashboard', { period: 'today' }), 'staffNotAllowed');
  assert.equal(await phone.fails('readActivity', { after: null }), 'staffNotAllowed');
  const words = await phone.do('readReceiptWords', null);
  assert.equal(await phone.fails('saveReceiptWords', { ...words, name: 'Other' }), 'staffNotAllowed');
});

test('changed receipt words are kept and printed', async () => {
  const words = await phone.do('readReceiptWords', null);
  assert.equal(words.name, 'Ruby Licious');
  assert.equal(await phone.fails('saveReceiptWords', { ...words, name: '' }), 'wordsInvalid');
  assert.equal(await phone.fails('saveReceiptWords', { ...words, tagline: 'x'.repeat(61) }), 'wordsInvalid');
  await phone.do('saveReceiptWords', { ...words, address: 'Main Bazar 7' });
  await phone.reopen();
  await phone.do('signIn', manager);
  assert.equal((await phone.do('readReceiptWords', null)).address, 'Main Bazar 7');
  const order = makeOrder();
  await phone.do('saveOrder', order);
  const print = { printJobId: createUuidV7(testNow), document: 'receipt', orderId: order.orderId } as const;
  assert.match(JSON.stringify((await phone.do('startPrint', print)).paper), /Main Bazar 7/);
});
