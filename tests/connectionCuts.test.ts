import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'vitest';
import { assertCloudHasExactly, seededRandom } from './support/checks.ts';
import { startCutProxy, type Cut, type CutProxy } from './support/cutProxy.ts';
import { roomyLimits, Shop, type Counter } from './support/shop.ts';

let shop: Shop;
let counter: Counter;
let proxy: CutProxy | null;
let nextCut: () => Cut | null;
beforeEach(async () => {
  shop = await Shop.open(roomyLimits);
  counter = await shop.addCounter('D1');
  nextCut = () => null;
});
afterEach(async () => {
  await proxy?.close();
  proxy = null;
  await shop.close();
});

test('a cut at every step of a send loses nothing and repeats nothing', async () => {
  proxy = await startCutProxy(shop.port, () => nextCut());
  const steps: Cut[] = [
    { at: 'connect' },
    ...[0, 1, 40, 200, 400, 700, 1_000, 1_500, 2_500, 4_000].map((afterBytes): Cut => ({ at: 'request', afterBytes })),
    { at: 'answerLost' },
    ...[1, 15, 60, 120, 200, 300, 450].map((afterBytes): Cut => ({ at: 'answer', afterBytes })),
  ];
  let sold = 0;
  for (const step of steps) {
    counter.sell(5);
    sold += 5;
    const cutsBefore = proxy.cuts();
    let remaining: Cut | null = step;
    nextCut = () => {
      const cut = remaining;
      remaining = null;
      return cut;
    };
    const result = await counter.sync(proxy.address);
    assert.equal(result.kind, 'unknown', `${JSON.stringify(step)} was not noticed`);
    assert.equal(proxy.cuts(), cutsBefore + 1);
    assert.equal(counter.status().waiting, 5, 'an entry was marked as sent without an answer');
    const alreadyInCloud = step.at === 'answerLost' || step.at === 'answer';
    assert.equal(await shop.cloud.count('orders'), alreadyInCloud ? sold : sold - 5, JSON.stringify(step));

    assert.deepEqual(await counter.sync(proxy.address), { kind: 'upToDate' });
    await assertCloudHasExactly(shop, counter, sold);
  }
});

test('500 orders survive a connection that keeps breaking at random places', async () => {
  counter.sell(500);
  const random = seededRandom(20_261_228);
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
  while ((await counter.sync(proxy.address, 10)).kind !== 'upToDate') {
    attempts += 1;
    assert.ok(attempts < 2_000, 'sync never finished');
  }
  assert.ok(proxy.cuts() >= 50, `only ${proxy.cuts()} cuts happened`);
  await assertCloudHasExactly(shop, counter, 500);
});
