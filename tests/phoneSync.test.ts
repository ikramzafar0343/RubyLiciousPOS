import assert from 'node:assert/strict';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { seededRandom } from './support/checks.ts';
import { startCutProxy, type Cut, type CutProxy } from './support/cutProxy.ts';
import { cashier, ShopPhone } from './support/phone.ts';
import { cloudTotals, roomyLimits, Shop } from './support/shop.ts';

let shop: Shop;
let one: ShopPhone;
let proxy: CutProxy | null = null;
let nextCut: () => Cut | null = () => null;
beforeEach(async () => {
  shop = await Shop.open(roomyLimits);
  one = await ShopPhone.open(shop);
  nextCut = () => null;
});
afterEach(async () => {
  await proxy?.close();
  proxy = null;
  await one.close();
  await shop.close();
});

/** Nothing lost, repeated or changed: the same orders and money, and one entry for each. */
async function assertCloudHasExactly(orders: number): Promise<void> {
  assert.equal(await one.waiting(), 0);
  assert.deepEqual(await cloudTotals(shop.cloud), await one.totals());
  for (const table of ['orders', 'payments']) assert.equal(await shop.cloud.count(table), orders, table);
  assert.equal(await shop.cloud.count('sync_entries'), orders + 1, 'every order and the start of the shift');
  const numbers = await shop.cloud.rows<{ number: string }>('SELECT DISTINCT order_number AS number FROM orders');
  assert.equal(numbers.length, orders);
}

test('500 orders made without internet all reach the cloud once, while selling goes on', async () => {
  await one.sell(500);
  assert.equal(await one.waiting(), 500);
  assert.equal(await shop.cloud.count('orders'), 0);
  // The app itself syncs now, and people keep selling.
  await one.phone.app.connect();
  await one.sell(50);
  await expect.poll(() => one.waiting(), { timeout: 20_000 }).toBe(0);
  await expect.poll(async () => (await one.phone.do('readStatus', null)).sync.connection).toBe('online');
  await assertCloudHasExactly(550);
});

test('a cut at every step of a send loses nothing and repeats nothing', async () => {
  proxy = await startCutProxy(shop.port, () => nextCut());
  const steps: Cut[] = [
    { at: 'connect' },
    ...[0, 1, 200, 700, 1_500, 4_000].map((afterBytes): Cut => ({ at: 'request', afterBytes })),
    { at: 'answerLost' },
    ...[1, 60, 200, 450].map((afterBytes): Cut => ({ at: 'answer', afterBytes })),
  ];
  let sold = 0;
  for (const step of steps) {
    await one.sell(5);
    sold += 5;
    let remaining: Cut | null = step;
    nextCut = () => {
      const cut = remaining;
      remaining = null;
      return cut;
    };
    assert.equal((await one.sync(proxy.address)).kind, 'unknown', `${JSON.stringify(step)} was not noticed`);
    assert.equal(await one.waiting(), 5, 'an entry was marked as sent without an answer');
    const alreadyInCloud = step.at === 'answerLost' || step.at === 'answer';
    assert.equal(await shop.cloud.count('orders'), alreadyInCloud ? sold : sold - 5, JSON.stringify(step));
    // The app is closed before it could try again.
    await one.phone.reopen();
    await one.phone.do('signIn', cashier);
    assert.deepEqual(await one.sync(proxy.address), { kind: 'upToDate' });
    await assertCloudHasExactly(sold);
  }
});

test('200 orders survive a connection that keeps breaking at random places', async () => {
  await one.sell(200);
  const random = seededRandom(20_261_229);
  const pick = (largest: number): number => Math.floor(random() * largest);
  proxy = await startCutProxy(shop.port, () => {
    const choice = random();
    if (choice < 0.1) return { at: 'connect' };
    if (choice < 0.35) return { at: 'request', afterBytes: pick(12_000) };
    if (choice < 0.6) return { at: 'answerLost' };
    if (choice < 0.8) return { at: 'answer', afterBytes: pick(2_000) };
    return null;
  });
  let attempts = 0;
  while ((await one.sync(proxy.address, 5)).kind !== 'upToDate') {
    attempts += 1;
    assert.ok(attempts < 1_000, 'sync never finished');
  }
  assert.ok(proxy.cuts() >= 25, `only ${proxy.cuts()} cuts happened`);
  await assertCloudHasExactly(200);
});

test('the same 50 orders sent 100 times make 50 orders', async () => {
  await one.sell(50);
  for (let round = 0; round < 10; round += 1) {
    await Promise.all(Array.from({ length: 10 }, () => one.sync()));
  }
  await one.syncAll();
  await assertCloudHasExactly(50);
});

test('a blocked phone reads nothing more, and its last sales go only to a person who checks them', async () => {
  const orderIds = await one.sell(3);
  await shop.cloud.owner.query("UPDATE devices SET status = 'blocked' WHERE number_series = 'M1'");
  const result = await one.sync();
  assert.deepEqual([result.kind, 'code' in result && result.code], ['refused', 'deviceBlocked']);
  assert.equal(await shop.cloud.count('orders'), 0);
  const kept = await shop.cloud.rows<{ id: string }>(
    "SELECT record_id::text AS id FROM sync_entries WHERE kind = 'orderCreated' AND review_reason IS NOT NULL ORDER BY sequence",
  );
  assert.deepEqual(
    kept.map(({ id }) => id),
    orderIds,
  );
  assert.equal((await one.phone.do('readStatus', null)).sync.needsReview, 3, 'the phone shows them too');
});
