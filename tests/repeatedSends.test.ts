import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { buildServer } from '@ruby/cloud-backend';
import { afterEach, beforeEach, test } from 'vitest';
import { assertCloudHasExactly, sendRaw, waitingEntries } from './support/checks.ts';
import { roomyLimits, settingsFor, Shop, type CloudServer, type Counter } from './support/shop.ts';

let shop: Shop;
let counter: Counter;
beforeEach(async () => {
  shop = await Shop.open(roomyLimits);
  counter = await shop.addCounter('D1');
});
afterEach(() => shop.close());

test('one entry sent 100 times at once to 4 copies of the API makes one order', async () => {
  counter.sell(1);
  const entries = waitingEntries(counter);
  const copies: CloudServer[] = [];
  const addresses = [shop.address];
  for (let index = 0; index < 3; index += 1) {
    const copy = buildServer(settingsFor(shop.cloud, roomyLimits));
    await copy.listen({ host: '127.0.0.1', port: 0 });
    copies.push(copy);
    addresses.push(`http://127.0.0.1:${(copy.server.address() as AddressInfo).port}`);
  }

  const answers = await Promise.all(
    Array.from({ length: 100 }, (_, index) => sendRaw(addresses[index % 4] as string, counter, entries)),
  );
  await Promise.all(copies.map((copy) => copy.close()));

  const saved = answers.filter((answer) => answer.status === 200);
  assert.ok(saved.length >= 1);
  for (const answer of saved) assert.deepEqual(answer.body['results'], saved[0]?.body['results']);
  // Any other answer must say honestly that it is busy, so the device sends again.
  for (const answer of answers.filter((one) => one.status !== 200)) {
    assert.deepEqual([answer.status, answer.body['code']], [503, 'temporarilyUnavailable']);
    assert.equal(answer.headers.get('retry-after'), '1');
  }
  assert.deepEqual(await counter.sync(shop.address), { kind: 'upToDate' });
  await assertCloudHasExactly(shop, counter, 1);
});

test('a full batch of 50 sent 20 times gives the first answer every time', async () => {
  counter.sell(50);
  const entries = waitingEntries(counter);
  const first = await sendRaw(shop.address, counter, entries);
  assert.equal(first.status, 200);
  for (let index = 0; index < 19; index += 1) {
    const again = await sendRaw(shop.address, counter, entries);
    assert.deepEqual(again.body['results'], first.body['results']);
    assert.equal(again.body['confirmedSequence'], 50);
  }
  await counter.sync(shop.address);
  await assertCloudHasExactly(shop, counter, 50);
});

test('a batch that is partly known saves only the new part', async () => {
  counter.sell(10);
  const entries = waitingEntries(counter);
  assert.equal((await sendRaw(shop.address, counter, entries.slice(0, 6))).status, 200);
  const answer = await sendRaw(shop.address, counter, entries.slice(3));
  assert.equal(answer.status, 200);
  assert.equal((answer.body['results'] as unknown[]).length, 7);
  await counter.sync(shop.address);
  await assertCloudHasExactly(shop, counter, 10);
});

test('the same ID with a changed amount is refused with 409 and the first order is kept', async () => {
  counter.sell(1);
  const [entry] = waitingEntries(counter);
  assert.ok(entry);
  await sendRaw(shop.address, counter, [entry]);
  const totals = { ...(entry.payload['totals'] as object), totalPaisa: 1 };
  const answer = await sendRaw(shop.address, counter, [{ ...entry, payload: { ...entry.payload, totals } }]);
  assert.deepEqual([answer.status, answer.body['code']], [409, 'mutationReused']);
  await counter.sync(shop.address);
  await assertCloudHasExactly(shop, counter, 1);
});

test('a missing entry is asked for by number and nothing after it is saved', async () => {
  counter.sell(5);
  const entries = waitingEntries(counter);
  assert.equal((await sendRaw(shop.address, counter, entries.slice(0, 2))).status, 200);
  const gap = await sendRaw(shop.address, counter, entries.slice(3));
  assert.deepEqual([gap.status, gap.body['code'], gap.body['expectedSequence']], [409, 'sequenceGap', 3]);
  const mixed = await sendRaw(shop.address, counter, [entries[2], entries[4]]);
  assert.deepEqual([mixed.status, mixed.body['code']], [400, 'entriesOutOfOrder']);
  assert.equal(await shop.cloud.count('orders'), 2);
});
