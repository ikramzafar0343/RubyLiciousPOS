import assert from 'node:assert/strict';
import { test } from 'vitest';
import { mergeStage, orderStages } from '@ruby/business-rules';
import type { OrderChangedPayload } from '@ruby/contracts';
import { mergeOrderChange, type OrderState } from './mergeOrderChange.ts';

const order: OrderState = {
  version: 3,
  stage: 'kitchen',
  isDeleted: false,
  totalPaisa: 40_000,
  keptPaisa: 0,
  detailsVersion: 1,
  detailsDeviceId: 'first',
  reviewReason: null,
  reviewVersion: null,
};

/** Only the parts that the merge reads. */
const change = (parts: Partial<OrderChangedPayload>): OrderChangedPayload =>
  ({
    change: 'moved',
    seenVersion: 3,
    stage: null,
    isDeleted: false,
    details: null,
    payment: null,
    refund: null,
    ...parts,
  }) as OrderChangedPayload;

const money = (amountPaisa: number): never => ({ amountPaisa }) as never;

test('two devices that move one order end at the same stage in either arrival order', () => {
  for (const start of orderStages) {
    for (const first of orderStages) {
      for (const second of orderStages) {
        const one = mergeStage(mergeStage(start, first).stage, second).stage;
        const other = mergeStage(mergeStage(start, second).stage, first).stage;
        const isDispute = [start, first, second].includes('cancelled') && [start, first, second].includes('completed');
        if (!isDispute) assert.equal(one, other, `${start}, ${first}, ${second}`);
      }
    }
  }
});

test('cancelled on one device and completed on the other goes to a person', () => {
  const cancelled = { ...order, stage: 'cancelled' as const };
  const merged = mergeOrderChange(cancelled, change({ stage: 'completed' }), 'second');
  assert.deepEqual([merged.stage, merged.reviewReason], ['cancelled', 'cancelledAndCompleted']);
});

test('the money decides if an order needs review', () => {
  const reason = (state: Partial<OrderState>, parts: Partial<OrderChangedPayload>): string | null =>
    mergeOrderChange({ ...order, ...state }, change(parts), 'second').reviewReason;
  assert.equal(reason({}, { payment: money(40_000) }), null);
  assert.equal(reason({ keptPaisa: 40_000 }, { payment: money(40_000) }), 'overpaid');
  assert.equal(reason({}, { payment: money(10_000) }), 'partlyPaid');
  assert.equal(reason({ keptPaisa: 40_000 }, { stage: 'cancelled' }), 'paidAndCancelled');
  assert.equal(reason({ keptPaisa: 40_000 }, { stage: 'cancelled', refund: money(40_000) }), null);
  assert.equal(reason({ stage: 'cancelled' }, { refund: money(40_000) }), 'refundedTooMuch');
  assert.equal(reason({ keptPaisa: 80_000, reviewReason: 'overpaid' }, { refund: money(40_000) }), null);
});

test('an order that needs review is never hidden', () => {
  const paid = mergeOrderChange({ ...order, keptPaisa: 40_000 }, change({ isDeleted: true }), 'second');
  assert.deepEqual([paid.isDeleted, paid.reviewReason], [false, 'paidAndCancelled']);
  const unpaid = mergeOrderChange(order, change({ isDeleted: true }), 'second');
  assert.deepEqual([unpaid.isDeleted, unpaid.reviewReason], [true, null]);
});

test('the second of two edits is kept as a suggestion, and one device may edit twice', () => {
  const details = { totals: { totalPaisa: 50_000 } } as never;
  const edited = { ...order, detailsVersion: 3 };
  const other = mergeOrderChange(edited, change({ details, seenVersion: 2 }), 'second');
  assert.deepEqual([other.areDetailsUsed, other.reviewReason], [false, 'editedOnBoth']);
  const same = mergeOrderChange(edited, change({ details, seenVersion: 2 }), 'first');
  assert.deepEqual([same.areDetailsUsed, same.reviewReason], [true, null]);
});

test('a person settles only what they have seen', () => {
  const state = { ...order, reviewReason: 'editedOnBoth', reviewVersion: 3 };
  const settle = (seenVersion: number): string | null =>
    mergeOrderChange(state, change({ change: 'reviewed', seenVersion }), 'second').reviewReason;
  assert.equal(settle(2), 'editedOnBoth');
  assert.equal(settle(3), null);
});
