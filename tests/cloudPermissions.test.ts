import assert from 'node:assert/strict';
import { rupees } from '@ruby/business-rules';
import type { ReceivedEntry } from '@ruby/contracts';
import { testCashier, testManager } from '@ruby/desktop-backend/test-support';
import { saveProduct } from '@ruby/desktop-backend/test-support/actions';
import { readMenu } from '@ruby/desktop-database';
import { afterEach, beforeEach, test } from 'vitest';
import { sendRaw, waitingEntries } from './support/checks.ts';
import { change, newId, refund, TwoCounters } from './support/twoCounters.ts';

let two: TwoCounters;
beforeEach(async () => {
  two = await TwoCounters.open();
});
afterEach(() => two.close());

type Payload = Readonly<Record<string, unknown>>;
const withPayload = (entry: ReceivedEntry, changes: Payload): ReceivedEntry => ({
  ...entry,
  payload: { ...entry.payload, ...changes },
});

async function send(entries: readonly ReceivedEntry[]): Promise<Array<string | null>> {
  const answer = await sendRaw(two.shop.address, two.first, entries);
  assert.equal(answer.status, 200, JSON.stringify(answer.body));
  return (answer.body['results'] as Array<{ reviewReason: string | null }>).map((result) => result.reviewReason);
}

/** A cancelled order with its money given back, approved by a manager, not sent yet. */
async function cancelled(): Promise<ReceivedEntry> {
  const orderId = await two.sharedOrder();
  change(two.first, orderId, { stage: 'cancelled', refund: refund(1_350) });
  const [entry] = waitingEntries(two.first);
  assert.ok(entry);
  return entry;
}

const wrong: ReadonlyArray<readonly [reason: string, changes: Payload]> = [
  ['approvalMissing', { approval: null }],
  ['approverNotManager', { approval: { approvalId: newId(), approvedBy: testCashier.staffId } }],
  ['actionWrong', { action: 'createOrder', approval: null }],
  ['refundInvalid', { refund: { refundId: newId(), amountPaisa: 0 } }],
];
for (const [reason, changes] of wrong) {
  test(`the cloud checks a refund again: ${reason}`, async () => {
    const entry = await cancelled();
    assert.deepEqual(await send([withPayload(entry, changes)]), [reason]);
    assert.equal(await two.shop.cloud.count('refunds'), 0);
  });
}

test('one approval counts for one order only', async () => {
  const [one, other] = [await two.sharedOrder(), await two.sharedOrder()];
  for (const orderId of [one, other]) change(two.first, orderId, { stage: 'cancelled', refund: refund(1_350) });
  const [first, second] = waitingEntries(two.first);
  assert.ok(first && second);
  assert.deepEqual(await send([first, withPayload(second, { approval: first.payload['approval'] })]), [
    null,
    'approvalReused',
  ]);
  assert.equal(await two.shop.cloud.count('refunds'), 1);
});

test('an unknown order and an unapproved edit of a paid order go to a person', async () => {
  const orderId = await two.sharedOrder();
  change(two.first, orderId, { customerPhone: '0300 0000000' });
  const [entry] = waitingEntries(two.first);
  assert.ok(entry);
  const copy = { ...entry, mutationId: newId(), sequence: entry.sequence + 1 };
  const seenAll = { action: 'editUnpaidOrder', approval: null, seenVersion: 9 };
  assert.deepEqual(await send([{ ...entry, recordId: newId() }, withPayload(copy, seenAll)]), [
    'orderUnknown',
    'approvalMissing',
  ]);
});

test('a cashier cannot change the menu, also not by sending it straight to the cloud', async () => {
  await two.syncAll();
  const [item] = readMenu(two.first.database);
  assert.ok(item);
  saveProduct(two.first.database, { ...item, prices: item.prices.map(() => rupees(1)) }, testManager, new Date());
  const [entry] = waitingEntries(two.first);
  assert.ok(entry);
  assert.deepEqual(await send([{ ...entry, staffId: testCashier.staffId }]), ['staffNotAllowed']);
  assert.equal(await two.shop.cloud.count('menu_items'), 0);
});
