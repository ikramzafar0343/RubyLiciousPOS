import assert from 'node:assert/strict';
import { buildServer } from '@ruby/cloud-backend';
import { afterEach, beforeEach, test } from 'vitest';
import { sendRaw, waitingEntries } from './support/checks.ts';
import { roomyLimits, settingsFor, Shop, type Counter } from './support/shop.ts';

let shop: Shop;
let counter: Counter;
beforeEach(async () => {
  shop = await Shop.open();
  counter = await shop.addCounter('D1');
});
afterEach(() => shop.close());

const get = async (path: string, credential = counter.device.credential) => {
  const response = await fetch(`${shop.address}${path}`, { headers: { authorization: `Bearer ${credential}` } });
  return { status: response.status, body: (await response.json()) as Record<string, unknown> };
};

test('an unknown device gets nothing and saves nothing', async () => {
  counter.sell(1);
  const entries = waitingEntries(counter);
  for (const authorization of ['', 'Bearer x', `Bearer ${'A'.repeat(43)}`, `Basic ${counter.device.credential}`]) {
    const answer = await sendRaw(shop.address, counter, entries, { headers: { authorization } });
    assert.deepEqual([answer.status, answer.body['code']], [401, 'deviceLoginInvalid']);
    assert.match(answer.headers.get('content-type') ?? '', /application\/problem\+json/);
  }
  assert.equal((await get('/api/v1/sync/changes?after=0&mark=&limit=20', 'A'.repeat(43))).status, 401);
  assert.equal(await shop.cloud.count('sync_entries'), 0);
});

test('a device cannot send as another device or read another restaurant', async () => {
  counter.sell(1);
  const other = await shop.cloud.addDevice(await shop.cloud.addRestaurant(), 'D1');
  const headers = { authorization: `Bearer ${other.credential}` };
  const answer = await sendRaw(shop.address, counter, waitingEntries(counter), { headers });
  assert.deepEqual([answer.status, answer.body['code']], [403, 'deviceMismatch']);

  await counter.sync(shop.address);
  const seen = await get('/api/v1/sync/changes?after=0&mark=&limit=20', other.credential);
  assert.deepEqual([seen.status, seen.body['changes']], [200, []]);
});

test('unknown fields, wrong shapes, bad paging and oversized requests are refused', async () => {
  counter.sell(1);
  const [entry] = waitingEntries(counter);
  assert.ok(entry);
  const codeOf = async (...input: Parameters<typeof sendRaw>) => {
    const answer = await sendRaw(...input);
    return [answer.status, answer.body['code']];
  };
  const invalid = [400, 'requestInvalid'];
  assert.deepEqual(await codeOf(shop.address, counter, [{ ...entry, restaurantId: 'x' }]), invalid);
  assert.deepEqual(await codeOf(shop.address, counter, [entry], { body: { role: 'manager' } }), invalid);
  assert.deepEqual(await codeOf(shop.address, counter, [{ ...entry, sequence: '1' }]), invalid);
  assert.deepEqual(await codeOf(shop.address, counter, []), invalid);
  assert.deepEqual(await codeOf(shop.address, counter, Array(51).fill(entry)), invalid);
  assert.deepEqual(
    await codeOf(shop.address, counter, [entry], { body: { deviceTime: '2026-99-99T00:00:00.000Z' } }),
    invalid,
  );
  const large = { ...entry, payload: { text: 'x'.repeat(300_000) } };
  assert.deepEqual(await codeOf(shop.address, counter, [large]), [413, 'requestTooLarge']);
  assert.deepEqual(await codeOf(shop.address, counter, [{ ...entry, schemaVersion: 3 }]), [
    409,
    'schemaVersionUnsupported',
  ]);
  for (const query of [
    '',
    '?after=-1&mark=&limit=20',
    '?after=0&mark=&limit=51',
    '?after=0&mark=x&limit=20',
    '?after=0&mark=&limit=20&all=true',
  ]) {
    assert.equal((await get(`/api/v1/sync/changes${query}`)).status, 400, query);
  }
  assert.equal((await get('/api/v1/nothing')).status, 404);
  assert.equal(await shop.cloud.count('sync_entries'), 0);
});

test('too many requests get 429 with a waiting time, and another device is not affected', async () => {
  const second = await shop.addCounter('M1');
  const limited = buildServer(settingsFor(shop.cloud, { ...roomyLimits, sendsPerDevice: 3 }));
  const address = await limited.listen({ host: '127.0.0.1', port: 0 });
  counter.sell(1);
  second.sell(1);
  const answers = await Promise.all(
    Array.from({ length: 8 }, () => sendRaw(address, counter, waitingEntries(counter))),
  );
  const refused = answers.filter((answer) => answer.status === 429);
  assert.equal(refused.length, 5);
  const seconds = Number(refused[0]?.headers.get('retry-after'));
  assert.ok(seconds >= 1 && seconds <= 60);
  assert.equal((await sendRaw(address, second, waitingEntries(second))).status, 200);
  await limited.close();
});

test('if requests cannot be counted, they are refused and not let through', async () => {
  counter.sell(1);
  await shop.cloud.rows('REVOKE INSERT ON request_counters FROM ruby_api');
  const answer = await sendRaw(shop.address, counter, waitingEntries(counter));
  assert.deepEqual([answer.status, answer.body['code']], [503, 'temporarilyUnavailable']);
  assert.equal(await shop.cloud.count('orders'), 0);
});

test('with the database gone the API stays alive, says it is not ready, and invents nothing', async () => {
  const lines: string[] = [];
  const settings = settingsFor(shop.cloud, roomyLimits);
  const broken = buildServer({
    ...settings,
    database: { ...settings.database, port: 1 },
    logger: { level: 'info', stream: { write: (line: string) => void lines.push(line) } },
  });
  const address = await broken.listen({ host: '127.0.0.1', port: 0 });
  counter.sell(1);
  assert.equal((await fetch(`${address}/api/v1/health/alive`)).status, 200);
  assert.equal((await fetch(`${address}/api/v1/health/ready`)).status, 503);
  const answer = await sendRaw(address, counter, waitingEntries(counter));
  assert.deepEqual([answer.status, answer.body['code']], [503, 'temporarilyUnavailable']);
  assert.equal((await counter.sync(address)).kind, 'unknown');
  assert.equal(counter.status().waiting, 1);
  await broken.close();
  assert.ok(!lines.join('').includes(counter.device.credential), 'the device login is in the log');
  assert.equal((await fetch(`${shop.address}/api/v1/health/ready`)).status, 200);
});

test('two overlapping sends never let a reader skip a change', async () => {
  const second = await shop.addCounter('M1');
  const slow = await shop.cloud.owner.connect();
  try {
    // A slow writer has taken place 1 in the feed but has not committed yet.
    await slow.query('BEGIN');
    await slow.query('UPDATE restaurants SET last_feed_position = last_feed_position + 1');
    counter.sell(1);
    const waiting = counter.sync(shop.address);
    await new Promise((resolve) => setTimeout(resolve, 100));
    const early = await get('/api/v1/sync/changes?after=0&mark=&limit=20', second.device.credential);
    assert.deepEqual([early.body['changes'], early.body['nextPosition']], [[], 0]);
    await slow.query('ROLLBACK');
    assert.deepEqual(await waiting, { kind: 'upToDate' });
  } finally {
    slow.release();
  }
  assert.deepEqual(await second.sync(shop.address), { kind: 'upToDate' });
  assert.equal(second.rows('SELECT order_id FROM orders').length, 1);
});

test('many counters writing at once give an unbroken feed that a reader follows completely', async () => {
  const counters = await Promise.all(['M1', 'M2', 'M3', 'M4'].map((series) => shop.addCounter(series)));
  for (const each of counters) each.sell(30);
  let unfinished = counters.length;
  const syncAll = async (each: Counter): Promise<void> => {
    while ((await each.sync(shop.address, 7)).kind !== 'upToDate')
      await new Promise((resolve) => setTimeout(resolve, 20));
    unfinished -= 1;
  };
  const reader = (async () => {
    while (unfinished > 0) await counter.sync(shop.address, 5);
  })();
  await Promise.all(counters.map(syncAll));
  await reader;
  await syncAll(counter);
  assert.equal(counter.rows('SELECT order_id FROM orders').length, 120);
  assert.equal(await shop.cloud.count('sync_feed'), 120);
});
