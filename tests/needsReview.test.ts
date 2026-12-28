import assert from 'node:assert/strict';
import { createUuidV7, rupees } from '@ruby/business-rules';
import { makeOrder } from '@ruby/desktop-backend/test-support';
import type { OrderCreatedPayload, ReceivedEntry } from '@ruby/contracts';
import { afterEach, beforeEach, test } from 'vitest';
import { sendRaw, waitingEntries } from './support/checks.ts';
import { Shop, type Counter } from './support/shop.ts';

let shop: Shop;
let counter: Counter;
beforeEach(async () => {
  shop = await Shop.open();
  counter = await shop.addCounter('D1');
});
afterEach(() => shop.close());

type Change = (entry: ReceivedEntry, payload: OrderCreatedPayload) => Partial<ReceivedEntry>;

const problems: ReadonlyArray<readonly [reason: string, change: Change]> = [
  ['totalsDiffer', (_, payload) => ({ payload: { ...payload, totals: { ...payload.totals, totalPaisa: 1 } } })],
  ['payloadInvalid', (_, payload) => ({ payload: { ...payload, surprise: true } })],
  ['payloadInvalid', () => ({ payload: {} })],
  ['kindUnknown', () => ({ kind: 'somethingNew' })],
  ['staffUnknown', () => ({ staffId: createUuidV7(new Date()) })],
  ['orderNumberWrongDevice', (_, payload) => ({ payload: { ...payload, orderNumber: 'M1-001' } })],
  ['orderNumberAlreadyUsed', (_, payload) => ({ payload: { ...payload, orderNumber: 'D1-001' } })],
  ['addressMissing', (_, payload) => ({ payload: { ...payload, orderType: 'delivery' } })],
  [
    'paymentTooLarge',
    (_, payload) => ({ payload: { ...payload, payment: { ...payload.payment, amountPaisa: rupees(9_999) } } }),
  ],
  // Impossible for PostgreSQL to store as text or as a date. They must not block the device for ever.
  ['payloadInvalid', (_, payload) => ({ payload: { ...payload, tableName: 'a\u0000b' } })],
  ['databaseRefused', (_, payload) => ({ payload: { ...payload, businessDate: '2026-02-31' } })],
  ['databaseRefused', () => ({ occurredAt: '2026-02-31T09:00:00.000Z' })],
];

test('entries the cloud cannot use are kept in full for review, and all other orders continue', async () => {
  counter.sell(1 + problems.length * 2);
  const original = waitingEntries(counter);
  const entries = original.map((entry, index) => {
    const problem = index % 2 === 1 ? problems[(index - 1) / 2] : undefined;
    return problem ? { ...entry, ...problem[1](entry, entry.payload as unknown as OrderCreatedPayload) } : entry;
  });

  const answer = await sendRaw(shop.address, counter, entries);
  assert.equal(answer.status, 200, JSON.stringify(answer.body));
  const results = answer.body['results'] as Array<{ outcome: string; reviewReason: string | null }>;
  assert.deepEqual(
    results.map((result) => result.reviewReason),
    entries.map((_, index) => (index % 2 === 1 ? problems[(index - 1) / 2]?.[0] : null)),
  );
  assert.equal(answer.body['confirmedSequence'], entries.length);
  assert.equal(await shop.cloud.count('orders'), 1 + problems.length);
  assert.equal(await shop.cloud.count('sync_feed'), 1 + problems.length);

  const kept = await shop.cloud.rows<{ entry: string }>(
    "SELECT entry::text AS entry FROM sync_entries WHERE outcome = 'needsReview' ORDER BY sequence",
  );
  assert.deepEqual(
    kept.map((row) => JSON.parse(row.entry) as unknown),
    entries.filter((_, index) => index % 2 === 1),
  );
  const again = await sendRaw(shop.address, counter, entries);
  assert.deepEqual(again.body['results'], results);
});

test('a second entry for the same order never makes a second order or payment', async () => {
  counter.sell(2);
  const [first, second] = waitingEntries(counter);
  assert.ok(first && second);
  await sendRaw(shop.address, counter, [first]);
  const copy = { ...second, recordId: first.recordId };
  const answer = await sendRaw(shop.address, counter, [copy]);
  assert.deepEqual((answer.body['results'] as Array<{ reviewReason: string }>)[0]?.reviewReason, 'orderAlreadyExists');
  assert.equal(await shop.cloud.count('orders'), 1);
  assert.equal(await shop.cloud.count('payments'), 1);
});

test('later entries for an order in review also wait for review', async () => {
  counter.sell(3);
  const entries = waitingEntries(counter);
  const [first, second, third] = entries;
  assert.ok(first && second && third);
  const batch = [{ ...first, payload: {} }, { ...second, recordId: first.recordId }, third];
  const answer = await sendRaw(shop.address, counter, batch);
  const reasons = (answer.body['results'] as Array<{ reviewReason: string | null }>).map((one) => one.reviewReason);
  assert.deepEqual(reasons, ['payloadInvalid', 'earlierEntryInReview', null]);
});

test('a good order stays good when a later entry for it has a problem and the database refuses another order', async () => {
  counter.sell(4);
  const [first, good, later, refused] = waitingEntries(counter);
  assert.ok(first && good && later && refused);
  const batch = [
    first,
    good,
    { ...later, recordId: good.recordId, kind: 'somethingNew' },
    { ...refused, occurredAt: '2026-02-31T09:00:00.000Z' },
  ];
  const answer = await sendRaw(shop.address, counter, batch);
  const reasons = (answer.body['results'] as Array<{ reviewReason: string | null }>).map((one) => one.reviewReason);
  assert.deepEqual(reasons, [null, null, 'kindUnknown', 'databaseRefused']);
  assert.equal(await shop.cloud.count('orders'), 2);
  assert.equal(await shop.cloud.count('payments'), 2);
});

test('a device blocked while its request is on the way is already treated as blocked', async () => {
  counter.sell(1);
  const manager = await shop.cloud.owner.connect();
  try {
    await manager.query('BEGIN');
    await manager.query("UPDATE devices SET status = 'blocked'");
    const sending = sendRaw(shop.address, counter, waitingEntries(counter));
    await new Promise((resolve) => setTimeout(resolve, 100));
    await manager.query('COMMIT');
    const answer = await sending;
    assert.equal(answer.status, 200, JSON.stringify(answer.body));
    assert.equal((answer.body['results'] as Array<{ reviewReason: string }>)[0]?.reviewReason, 'deviceBlocked');
  } finally {
    manager.release();
  }
  assert.equal(await shop.cloud.count('orders'), 0);
});

test('a blocked device can send only into review and can read nothing', async () => {
  counter.sell(2);
  await shop.cloud.rows("UPDATE devices SET status = 'blocked'");
  const result = await counter.sync(shop.address);
  assert.deepEqual([result.kind, 'code' in result && result.code], ['refused', 'deviceBlocked']);
  assert.deepEqual([counter.status().waiting, counter.status().needsReview], [0, 2]);
  assert.equal(await shop.cloud.count('orders'), 0);
  assert.equal(await shop.cloud.count('sync_entries'), 2);
});

test('a sale by a staff member who was removed since then is kept as a normal order', async () => {
  counter.sell(1, undefined, makeOrder({ customerName: 'Test customer' }));
  await shop.cloud.rows('UPDATE staff SET is_active = false');
  assert.deepEqual(await counter.sync(shop.address), { kind: 'upToDate' });
  assert.equal(await shop.cloud.count('orders'), 1);
});
