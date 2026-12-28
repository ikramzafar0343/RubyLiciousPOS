import assert from 'node:assert/strict';
import { connect } from 'node:net';
import { once } from 'node:events';
import { createCloudClient } from '@ruby/desktop-backend';
import { test } from 'vitest';
import { waitingEntries } from './support/checks.ts';
import { Shop } from './support/shop.ts';

test('the API finishes the current request and stops, even with a silent client connected', async () => {
  const shop = await Shop.open();
  const counter = await shop.addCounter('D1');
  counter.sell(50);
  const silent = connect(shop.port, '127.0.0.1');
  silent.on('error', () => undefined);
  await once(silent, 'connect');

  const cloud = createCloudClient(shop.address, counter.device.credential);
  const request = { deviceTime: new Date().toISOString(), entries: waitingEntries(counter) };
  const answer = cloud.sendEntries(request, new AbortController().signal);
  await once(shop.server.server, 'request');
  const started = performance.now();
  await shop.server.close();
  const took = performance.now() - started;

  assert.equal((await answer).kind, 'ok');
  assert.equal(await shop.cloud.count('orders'), 50);
  assert.ok(took < 3_000, `closing took ${took} ms`);
  await shop.close();
});
