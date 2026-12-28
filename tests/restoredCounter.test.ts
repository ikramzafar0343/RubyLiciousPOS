import assert from 'node:assert/strict';
import { addCounterSetupCode } from '@ruby/cloud-database';
import { saveNewOrder } from '@ruby/desktop-backend';
import { makeOrder } from '@ruby/desktop-backend/test-support';
import { readDevice, readSyncStatus } from '@ruby/desktop-database';
import { afterEach, beforeEach, test } from 'vitest';
import { startCutProxy, type Cut } from './support/cutProxy.ts';
import { NewCounter } from './support/newCounter.ts';
import { roomyLimits, Shop } from './support/shop.ts';

let shop: Shop;
let counters: NewCounter[];
let owner: string;
let first: NewCounter;
const pin = '583021';

beforeEach(async () => {
  shop = await Shop.open(roomyLimits);
  await shop.cloud.rows('DELETE FROM staff');
  counters = [];
  first = newCounter();
  assert.equal((await first.setUp(shop.address, await serverCode())).kind, 'ready');
  const person = { name: 'Test owner', role: 'manager', pin } as const;
  owner = (await first.addPerson(shop.address, person, null)).staffId;
  assert.deepEqual(await first.sync(shop.address), { kind: 'upToDate' });
});
afterEach(async () => {
  for (const counter of counters) counter.close();
  await shop.close();
});

function newCounter(): NewCounter {
  const counter = new NewCounter();
  counters.push(counter);
  return counter;
}
async function serverCode(): Promise<string> {
  const client = await shop.cloud.owner.connect();
  try {
    return await addCounterSetupCode(client, shop.restaurantId, 'Counter 1');
  } finally {
    client.release();
  }
}
const sell = (counter: NewCounter, count: number): void => {
  for (let index = 0; index < count; index += 1) {
    saveNewOrder(counter.database, makeOrder(), owner, new Date());
  }
};
const orderIds = (counter: NewCounter): unknown[] =>
  counter.database.prepare('SELECT order_id FROM orders ORDER BY order_id').pluck().all();
const cloudIds = async (): Promise<unknown[]> =>
  (await shop.cloud.rows<{ order_id: string }>('SELECT order_id FROM orders ORDER BY order_id')).map(
    (row) => row.order_id,
  );
const assertSameEverywhere = async (counter: NewCounter, orders: number): Promise<void> => {
  assert.equal(orderIds(counter).length, orders);
  assert.deepEqual(await cloudIds(), orderIds(counter));
  const { waiting, needsReview } = readSyncStatus(counter.database);
  assert.deepEqual({ waiting, needsReview }, { waiting: 0, needsReview: 0 });
};

test('a restored PC sells at once, then gets its lost orders back and sends the unsent ones', async () => {
  sell(first, 3);
  await first.sync(shop.address);
  sell(first, 2); // In the backup, but not in the cloud.
  const backup = await first.backUp();
  await first.sync(shop.address);
  sell(first, 4); // Not in the backup, but in the cloud.
  await first.sync(shop.address);

  await first.restore(backup, owner, pin);
  assert.equal(orderIds(first).length, 5);
  sell(first, 2);
  const { numberSeries } = readDevice(first.database);
  assert.notEqual(numberSeries, 'D1');
  assert.deepEqual(await first.sync(shop.address), { kind: 'upToDate' });
  await assertSameEverywhere(first, 11);
  assert.deepEqual(await shop.cloud.rows('SELECT number_series, status FROM devices ORDER BY status'), [
    { number_series: numberSeries, status: 'active' },
    { number_series: 'D1', status: 'replaced' },
  ]);
});

test('unsent sales in a backup reach the cloud on another PC with a setup code', async () => {
  sell(first, 3);
  const backup = await first.backUp();
  const other = newCounter();
  await other.restore(backup, owner, pin);
  sell(other, 2);
  const refused = await other.sync(shop.address);
  assert.deepEqual([refused.kind, 'code' in refused && refused.code], ['refused', 'setupCodeNeeded']);
  assert.equal((await cloudIds()).length, 0);

  assert.deepEqual(await other.registerWithCode(shop.address, await serverCode()), { kind: 'upToDate' });
  assert.deepEqual(await other.sync(shop.address), { kind: 'upToDate' });
  await assertSameEverywhere(other, 5);

  // If the old PC is still used by mistake, its new sales are kept, but a person must look at them.
  sell(first, 1);
  await first.sync(shop.address);
  const [last] = await shop.cloud.rows(
    'SELECT outcome, review_reason FROM sync_entries ORDER BY received_at DESC, sequence DESC LIMIT 1',
  );
  assert.deepEqual(last, { outcome: 'needsReview', review_reason: 'deviceBlocked' });
});

test('two restores before the internet is back lose nothing', async () => {
  sell(first, 1);
  await first.restore(await first.backUp(), owner, pin);
  sell(first, 1);
  await first.restore(await first.backUp(), owner, pin);
  sell(first, 1);
  assert.deepEqual(await first.sync(shop.address), { kind: 'upToDate' });
  await assertSameEverywhere(first, 3);
  assert.equal(await shop.cloud.count('devices'), 3);
});

test('a cut at every step of the registration makes one new device', async () => {
  const cuts: Cut[] = [
    { at: 'connect' },
    ...[0, 60, 200].map((afterBytes) => ({ at: 'request', afterBytes }) as const),
    { at: 'answerLost' },
    ...[0, 60, 200].map((afterBytes) => ({ at: 'answer', afterBytes }) as const),
  ];
  for (const [index, cut] of cuts.entries()) {
    await first.restore(await first.backUp(), owner, pin);
    sell(first, 1);
    let next: Cut | null = cut;
    const proxy = await startCutProxy(shop.port, () => {
      const now = next;
      next = null;
      return now;
    });
    const name = JSON.stringify(cut);
    assert.equal((await first.sync(proxy.address)).kind, 'unknown', name);
    first.restart();
    assert.deepEqual(await first.sync(proxy.address), { kind: 'upToDate' }, name);
    await proxy.close();
    assert.equal(await shop.cloud.count('devices'), index + 2, name);
    await assertSameEverywhere(first, index + 1);
  }
});

test('a number series that is already used is changed, and its orders are kept for review', async () => {
  await first.restore(await first.backUp(), owner, pin);
  const { numberSeries } = readDevice(first.database);
  await shop.cloud.addDevice(shop.restaurantId, numberSeries);
  sell(first, 1);
  assert.deepEqual(await first.sync(shop.address), { kind: 'upToDate' });
  assert.notEqual(readDevice(first.database).numberSeries, numberSeries);
  assert.equal(readSyncStatus(first.database).needsReview, 1);
  sell(first, 1);
  await first.sync(shop.address);
  assert.equal((await cloudIds()).length, 1);
});

test('a blocked PC cannot come back by restoring a backup', async () => {
  const backup = await first.backUp();
  await shop.cloud.rows("UPDATE devices SET status = 'blocked'");
  await first.restore(backup, owner, pin);
  const refused = await first.sync(shop.address);
  assert.deepEqual([refused.kind, 'code' in refused && refused.code], ['refused', 'setupCodeNeeded']);
  assert.equal(await shop.cloud.count('devices'), 1);
});
