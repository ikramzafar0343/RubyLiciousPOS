import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createSetupCode, formatSetupCode } from '@ruby/business-rules';
import { addCounterSetupCode } from '@ruby/cloud-database';
import { connectToCloud, saveNewOrder, StaffSession } from '@ruby/desktop-backend';
import { makeOrder } from '@ruby/desktop-backend/test-support';
import { afterEach, beforeEach, test } from 'vitest';
import { startCutProxy, type Cut } from './support/cutProxy.ts';
import { NewCounter } from './support/newCounter.ts';
import { roomyLimits, settingsFor, Shop } from './support/shop.ts';
import { buildServer } from '@ruby/cloud-backend';

const never = new AbortController().signal;
let shop: Shop;
let counters: NewCounter[];
beforeEach(async () => {
  shop = await Shop.open(roomyLimits);
  await shop.cloud.rows('DELETE FROM staff');
  counters = [];
});
afterEach(async () => {
  for (const counter of counters) counter.close();
  await shop.close();
});

const newCounter = (): NewCounter => {
  const counter = new NewCounter();
  counters.push(counter);
  return counter;
};
const serverCode = async (): Promise<string> => {
  const client = await shop.cloud.owner.connect();
  try {
    return await addCounterSetupCode(client, shop.restaurantId, 'Counter 1');
  } finally {
    client.release();
  }
};

test('from an empty PC to a synced sale: setup, first manager, cashier, PIN, order', async () => {
  const counter = newCounter();
  const ready = await counter.setUp(shop.address, formatSetupCode(await serverCode()).toLowerCase());
  assert.deepEqual(ready, { kind: 'ready', restaurantName: 'Test restaurant', numberSeries: 'D1' });

  const manager = await counter.addPerson(shop.address, { name: 'Test owner', role: 'manager', pin: '583021' }, null);
  assert.deepEqual(manager.result, { kind: 'saved' });
  const proof = { staffId: manager.staffId, pin: '583021' };
  const cashier = await counter.addPerson(shop.address, { name: 'Test cashier', role: 'cashier', pin: '4826' }, proof);
  assert.deepEqual(cashier.result, { kind: 'saved' });

  // From here on the PC works as in the shop: restarted, and offline until the last step.
  counter.restart();
  const session = new StaffSession(counter.database);
  assert.equal((await session.signIn(cashier.staffId, '4826')).kind, 'signedIn');
  const saved = saveNewOrder(counter.database, makeOrder(), session.requireStaff().staffId, new Date());
  assert.equal(saved.orderNumber, 'D1-001');
  assert.deepEqual(await counter.sync(shop.address), { kind: 'upToDate' });
  assert.deepEqual(await shop.cloud.rows('SELECT order_number, created_by FROM orders'), [
    { order_number: 'D1-001', created_by: cashier.staffId },
  ]);

  // A second counter gets a code from the first one, its own number series, and everyone's PIN.
  const code = createSetupCode();
  const cloud = await connectToCloud(counter.database, counter.keeper, shop.address);
  const codeHash = createHash('sha256').update(code).digest('hex');
  const request = { codeHash, kind: 'counter', deviceName: 'Counter 2', manager: proof } as const;
  const first = await cloud.makeSetupCode(request, never);
  assert.equal(first.kind, 'ok');
  assert.deepEqual(await cloud.makeSetupCode(request, never), first, 'the same request again gives the same answer');
  const second = newCounter();
  const answer = await second.setUp(shop.address, code);
  assert.equal(answer.kind === 'ready' && answer.numberSeries, 'D2');
  assert.deepEqual(await second.sync(shop.address), { kind: 'upToDate' });
  assert.equal((await new StaffSession(second.database).signIn(cashier.staffId, '4826')).kind, 'signedIn');
  assert.equal((second.database.prepare('SELECT count(*) AS total FROM orders').get() as { total: number }).total, 1);

  // A stolen PC is blocked from the other one and stays blocked.
  const { devices } = await cloud.listDevices(never).then((list) => (list.kind === 'ok' ? list.body : { devices: [] }));
  const stolen = devices.find((device) => device.numberSeries === 'D2');
  assert.ok(stolen);
  assert.equal((await cloud.blockDevice({ deviceId: stolen.deviceId, manager: proof }, never)).kind, 'ok');
  const refused = await second.sync(shop.address);
  assert.deepEqual([refused.kind, 'code' in refused && refused.code], ['refused', 'deviceBlocked']);
  assert.deepEqual(
    await shop.cloud.rows('SELECT action FROM access_log ORDER BY event_id'),
    ['deviceAdded', 'staffAdded', 'staffAdded', 'setupCodeMade', 'deviceAdded', 'deviceBlocked'].map((action) => ({
      action,
    })),
  );
});

test('a cut at every step of a setup makes one device, also after a restart of the PC', async () => {
  const cuts: Cut[] = [
    { at: 'connect' },
    ...[0, 1, 60, 200].map((afterBytes) => ({ at: 'request', afterBytes }) as const),
    { at: 'answerLost' },
    ...[0, 1, 60, 200].map((afterBytes) => ({ at: 'answer', afterBytes }) as const),
  ];
  for (const [index, cut] of cuts.entries()) {
    const counter = newCounter();
    const code = await serverCode();
    let next: Cut | null = cut;
    const proxy = await startCutProxy(shop.port, () => {
      const now = next;
      next = null;
      return now;
    });
    const name = JSON.stringify(cut);
    assert.equal((await counter.setUp(proxy.address, code)).kind, 'unknown', name);
    assert.equal(proxy.cuts(), 1, name);
    // The answer may arrive after the ten minutes have passed.
    if (cut.at === 'answerLost')
      await shop.cloud.rows("UPDATE device_setup_codes SET expires_at = now() - interval '1 day'");
    counter.restart();
    const answer = await counter.setUp(proxy.address, code);
    assert.equal(answer.kind === 'ready' && answer.numberSeries, `D${index + 1}`, name);
    await proxy.close();
    assert.equal(await shop.cloud.count('devices'), index + 1, name);
  }
});

test('a wrong, old or used code is refused, always with the same answer', async () => {
  const used = await serverCode();
  assert.equal((await newCounter().setUp(shop.address, used)).kind, 'ready');
  const old = await serverCode();
  await shop.cloud.rows('UPDATE device_setup_codes SET expires_at = now() WHERE device_id IS NULL');
  for (const code of [used, old, createSetupCode()]) {
    const answer = await newCounter().setUp(shop.address, code);
    assert.deepEqual(answer, { kind: 'refused', code: 'setupCodeInvalid', retryAfterSeconds: 0 });
  }
  assert.equal(await shop.cloud.count('devices'), 1);
});

test('one code sent by many PCs at once makes one device, and many codes at once get different numbers', async () => {
  const code = await serverCode();
  const answers = await Promise.all(Array.from({ length: 10 }, () => newCounter().setUp(shop.address, code)));
  assert.equal(answers.filter((answer) => answer.kind === 'ready').length, 1);

  const codes = await Promise.all(Array.from({ length: 6 }, serverCode));
  const more = await Promise.all(codes.map((each) => newCounter().setUp(shop.address, each)));
  const series = more.map((answer) => (answer.kind === 'ready' ? answer.numberSeries : answer.code)).sort();
  assert.deepEqual(series, ['D2', 'D3', 'D4', 'D5', 'D6', 'D7']);
});

test('the device login is encrypted on the PC, and the cloud holds only hashes', async () => {
  const counter = newCounter();
  const code = await serverCode();
  await counter.setUp(shop.address, code);
  const row = counter.database.prepare('SELECT encrypted_login AS login FROM device').get() as { login: Buffer };
  const login = await counter.keeper.decrypt(row.login);
  assert.match(login, /^[A-Za-z0-9_-]{43}$/);
  assert.ok(!row.login.includes(login));
  const [cloudRows] = await shop.cloud.rows<{ all: string }>(
    `SELECT (SELECT json_agg(d)::text FROM devices d) || (SELECT json_agg(c)::text FROM device_setup_codes c) AS all`,
  );
  assert.ok(cloudRows && !cloudRows.all.includes(login) && !cloudRows.all.includes(code));
  await assert.rejects(counter.setUp(shop.address, code), { code: 'deviceAlreadySetUp' });
});

test('guessing setup codes is stopped after a few tries', async () => {
  const limited = buildServer(settingsFor(shop.cloud, { ...roomyLimits, setupsPerAddress: 3 }));
  const address = await limited.listen({ host: '127.0.0.1', port: 0 });
  const codes: string[] = [];
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const answer = await newCounter().setUp(address, createSetupCode());
    codes.push(answer.kind === 'ready' ? 'ready' : answer.code);
  }
  await limited.close();
  assert.deepEqual(codes.slice(2), ['setupCodeInvalid', 'tooManyRequests', 'tooManyRequests']);
});
