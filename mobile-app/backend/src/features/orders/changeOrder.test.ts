import assert from 'node:assert/strict';
import { createUuidV7, rupees } from '@ruby/business-rules';
import type { ManagerProof } from '@ruby/contracts';
import { write } from '@ruby/mobile-database';
import type { OrderChangeRequest } from '@ruby/orders';
import { makeOrder } from '@ruby/orders/test-support';
import { afterEach, beforeEach, test } from 'vitest';
import { manager, TestPhone } from '../../../test-support/testPhone.ts';

let phone: TestPhone;
let orderId: string;
beforeEach(async () => {
  phone = await TestPhone.selling();
  const order = makeOrder({ payment: null });
  ({ orderId } = order);
  await phone.do('saveOrder', order);
});
afterEach(() => phone.close());

const newId = (): string => createUuidV7(phone.time);
const cash = (amount: number) => ({
  ...{ paymentId: newId(), method: 'cash' as const, reference: null },
  ...{ amountPaisa: rupees(amount), tenderedPaisa: rupees(amount) },
});

async function changed(changes: Partial<OrderChangeRequest>): Promise<OrderChangeRequest> {
  const { version, stage, orderType, tableName, customerPhone, deliveryAddress, lines } = await phone.do('readOrder', {
    orderId,
  });
  const present = { orderId, version, stage, orderType, tableName, customerPhone, deliveryAddress, lines };
  const nothing = { payment: null, refund: null, isDeleted: false, isReviewed: false, reason: null };
  return { ...present, ...nothing, changeId: newId(), ...changes };
}
const change = async (changes: Partial<OrderChangeRequest>, proof: ManagerProof | null = null) =>
  phone.do('changeOrder', { change: await changed(changes), manager: proof });

test('an order goes from unpaid to handed over, and every step waits for the cloud', async () => {
  await change({ payment: cash(1_350) });
  await change({ stage: 'ready' });
  await change({ stage: 'completed' });
  const { open, finished } = await phone.do('readOrders', null);
  assert.deepEqual([open.length, finished.length], [0, 1]);
  assert.deepEqual([finished[0]?.stage, finished[0]?.keptPaisa], ['completed', rupees(1_350)]);
  const kinds = await phone.read(async (tables) => (await tables.all('outbox')).map(({ entry }) => entry.kind));
  assert.deepEqual(kinds, ['shiftStarted', 'orderCreated', 'orderChanged', 'orderChanged', 'orderChanged']);
  assert.equal((await phone.do('readShift', null)).money.takenPaisa, rupees(1_350));
});

test('a second tap changes nothing, and an old screen cannot overwrite a newer order', async () => {
  const request = await changed({ stage: 'ready' });
  const old = await changed({ tableName: 'Table 9' });
  assert.equal((await phone.do('changeOrder', { change: request, manager: null })).alreadySaved, false);
  assert.equal((await phone.do('changeOrder', { change: request, manager: null })).alreadySaved, true);
  await phone.fails('changeOrder', { change: { ...request, stage: 'completed' }, manager: null });
  await phone.fails('changeOrder', { change: old, manager: null });
  assert.equal((await phone.do('readOrder', { orderId })).tableName, null);
});

test('a cashier needs a manager to cancel and give money back, and one approval works once', async () => {
  await change({ payment: cash(1_350) });
  const refund = { refundId: newId(), amountPaisa: rupees(1_350) };
  const request = await changed({ stage: 'cancelled', refund, reason: 'Customer left' });
  assert.equal(await phone.fails('changeOrder', { change: request, manager: null }), 'managerNeeded');
  const wrong = { ...manager, pin: '111111' };
  assert.equal(await phone.fails('changeOrder', { change: request, manager: wrong }), 'pinWrong');
  assert.equal((await phone.do('readOrder', { orderId })).stage, 'kitchen');
  await phone.do('changeOrder', { change: request, manager });
  const order = await phone.do('readOrder', { orderId });
  assert.deepEqual([order.stage, order.keptPaisa, order.refundedPaisa], ['cancelled', 0, rupees(1_350)]);
  const { approvals, last } = await phone.read(async (tables) => ({
    approvals: await tables.all('approvals'),
    last: (await tables.all('outbox')).at(-1)?.entry.payload as { approval: { approvedBy: string } },
  }));
  assert.equal(approvals.length, 1);
  assert.equal(last.approval.approvedBy, manager.staffId);
  assert.equal(
    await phone.fails('changeOrder', {
      change: await changed({ isDeleted: true, reason: 'Wrong order' }),
      manager: null,
    }),
    'managerNeeded',
  );
  const { money } = await phone.do('readShift', null);
  assert.deepEqual([money.takenPaisa, money.refundedPaisa], [rupees(1_350), rupees(1_350)]);
});

test("another device's order can be read without internet but not changed", async () => {
  await write(phone.app.database, async (tables) => {
    const record = await tables.get('orders', orderId);
    assert.ok(record);
    await tables.put('orders', { ...record, sourceDeviceId: '01900000-0000-7000-8000-0000000000d1' });
  });
  assert.equal((await phone.do('readOrder', { orderId })).isFromHere, false);
  const code = await phone.fails('changeOrder', { change: await changed({ tableName: 'Table 2' }), manager: null });
  assert.equal(code, 'needsInternet');
});
