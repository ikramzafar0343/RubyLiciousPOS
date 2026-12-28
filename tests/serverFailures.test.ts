import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'vitest';
import { ApiProcess } from './support/apiProcess.ts';
import { assertCloudHasExactly, seededRandom } from './support/checks.ts';
import { roomyLimits, Shop, type Counter } from './support/shop.ts';

let shop: Shop;
let counter: Counter;
beforeEach(async () => {
  shop = await Shop.open(roomyLimits);
  counter = await shop.addCounter('D1');
});
afterEach(() => shop.close());

test('500 orders survive the API being killed and the database dropping its connections', async () => {
  counter.sell(500);
  await shop.server.close();
  const api = new ApiProcess(shop.cloud, shop.port);
  await api.start();
  const random = seededRandom(7);
  let kills = 0;
  let droppedConnections = 0;
  const isFinished = (): boolean => counter.status().waiting === 0;
  const trouble = (async () => {
    while (!isFinished() && kills + droppedConnections < 60) {
      await new Promise((resolve) => setTimeout(resolve, 5 + random() * 60));
      if (random() < 0.35) {
        await api.stop('SIGKILL');
        kills += 1;
        await api.start();
      } else {
        droppedConnections += await shop.cloud.cutApiConnections();
      }
    }
  })();
  // Small batches keep the work going long enough to be interrupted many times.
  while (!isFinished()) {
    await counter.sync(shop.address, 3);
    // This process uses the real request limits, which would stop hundreds of tiny requests in one minute.
    await shop.cloud.rows('DELETE FROM request_counters');
  }
  await trouble;
  assert.ok(kills >= 2 && droppedConnections >= 5, `only ${kills} kills and ${droppedConnections} dropped connections`);

  assert.deepEqual(await counter.sync(shop.address), { kind: 'upToDate' });
  await assertCloudHasExactly(shop, counter, 500);
  assert.equal(await api.stop('SIGTERM'), 0, api.output);
});
