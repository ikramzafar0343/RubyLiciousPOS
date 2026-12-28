import assert from 'node:assert/strict';
import { rupees, toPaisa } from '@ruby/business-rules';
import { test } from 'vitest';
import {
  cancelling,
  canUndo,
  deleting,
  draftOf,
  isAnythingChanged,
  moneyOf,
  needsReason,
  toChange,
  undoing,
  type OrderDraft,
} from './orderDraft.ts';
import type { OrderChangeRequest } from './orderChangeRequest.ts';
import type { OrderView } from './views.ts';

const zero = toPaisa(0);
const unpaid: OrderView = {
  orderId: '01900000-0000-7000-8000-000000000010',
  orderNumber: 'D1-001',
  businessDate: '2026-12-28',
  createdAt: '2026-12-28T09:00:00.000Z',
  orderType: 'takeaway',
  stage: 'kitchen',
  tableName: null,
  customerName: null,
  customerPhone: null,
  deliveryAddress: null,
  discountPaisa: zero,
  chargesPaisa: zero,
  taxPaisa: zero,
  totalPaisa: rupees(800),
  keptPaisa: zero,
  refundedPaisa: zero,
  version: 3,
  editedAt: null,
  isFromHere: true,
  reviewReason: null,
  cloudVersion: 1,
  isWaitingToSync: false,
  lines: [
    {
      lineId: '01900000-0000-7000-8000-000000000011',
      menuItemId: '01900000-0000-7000-8000-000000000012',
      itemName: 'Test burger',
      sizeName: null,
      unitPricePaisa: rupees(400),
      quantity: 2,
      discountPaisa: zero,
      note: null,
    },
  ],
};
const paid: OrderView = { ...unpaid, keptPaisa: rupees(800) };

function changed(order: OrderView, part: Partial<OrderDraft>): OrderChangeRequest {
  const draft = { ...draftOf(order, () => undefined), ...part };
  const money = moneyOf(order, draft);
  assert.ok(money);
  return toChange(order, draft, money);
}
const quantity = (order: OrderView, count: number): Partial<OrderDraft> => ({
  lines: draftOf(order, () => undefined).lines.map((line) => ({ ...line, quantity: count })),
});

test('opening and saving without a change is no change', () => {
  for (const order of [unpaid, paid]) assert.equal(isAnythingChanged(order, changed(order, {})), false);
});

test('a smaller paid order gives the difference back and needs a reason', () => {
  const change = changed(paid, quantity(paid, 1));
  assert.equal(change.refund?.amountPaisa, rupees(400));
  assert.equal(change.payment, null);
  assert.equal(needsReason(paid, change), true);
  assert.equal(canUndo(paid, change), false);
});

test('a larger paid order takes the difference, and marking as unpaid gives all of it back', () => {
  const more = changed(paid, quantity(paid, 3));
  assert.deepEqual([more.payment?.amountPaisa, more.refund], [rupees(400), null]);
  assert.equal(changed(paid, { isPaid: false }).refund?.amountPaisa, rupees(800));
});

test('an unpaid order is changed without money or a reason, and can be put back', () => {
  const change = changed(unpaid, { ...quantity(unpaid, 1), orderType: 'dine_in', place: '7' });
  assert.deepEqual([change.payment, change.refund, change.tableName], [null, null, '7']);
  assert.equal(needsReason(unpaid, change), false);
  assert.equal(canUndo(unpaid, change), true);
  const back = undoing(unpaid, { ...unpaid, version: 4, tableName: '7' });
  assert.deepEqual([back.version, back.tableName, back.lines], [4, null, unpaid.lines]);
});

test('cancelling and deleting give back what was paid, and keep the items', () => {
  const cancel = cancelling(paid, 'Customer left');
  assert.deepEqual([cancel.stage, cancel.refund?.amountPaisa, cancel.lines], ['cancelled', rupees(800), paid.lines]);
  assert.equal(cancelling(unpaid, 'Customer left').refund, null);
  const remove = deleting(paid, 'Wrong order');
  assert.deepEqual([remove.isDeleted, remove.stage, remove.refund?.amountPaisa], [true, 'kitchen', rupees(800)]);
  const inPanel = changed(paid, { ...quantity(paid, 1), stage: 'cancelled', reason: ' Customer left ' });
  assert.deepEqual([inPanel.refund?.amountPaisa, inPanel.lines], [rupees(800), paid.lines]);
  assert.equal(inPanel.reason, 'Customer left');
});

test('the IDs of money and change stay the same when saving is tried again', () => {
  const draft = { ...draftOf(paid, () => undefined), ...quantity(paid, 1) };
  const money = moneyOf(paid, draft);
  assert.ok(money);
  assert.deepEqual(toChange(paid, draft, money), toChange(paid, draft, money));
  assert.equal(moneyOf(paid, { ...draft, lines: [] }), null);
});
