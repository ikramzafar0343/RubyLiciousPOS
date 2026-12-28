import assert from 'node:assert/strict';
import { createUuidV7, rupees } from '@ruby/business-rules';
import { makeOrder } from '@ruby/desktop-backend/test-support';
import { CounterApp, runAction } from '@ruby/desktop-backend/test-support/actions';
import { readDevice, readSyncStatus } from '@ruby/desktop-database';
import { afterEach, beforeEach, test } from 'vitest';
import { startCutProxy, type Cut } from './support/cutProxy.ts';
import { NewCounter } from './support/newCounter.ts';
import { makeSetupCode } from './support/phoneRequests.ts';
import { roomyLimits, Shop } from './support/shop.ts';

const pin = '583021';
const owner = createUuidV7(new Date());
const cashier = createUuidV7(new Date());
const proof = { staffId: owner, pin };
type Action = Parameters<typeof runAction>[1];

let shop: Shop;
let counter: NewCounter;
let app: CounterApp;
beforeEach(async () => {
  shop = await Shop.open(roomyLimits);
  await shop.cloud.rows('DELETE FROM staff');
  counter = new NewCounter();
  app = new CounterApp(counter.database, counter.keeper);
  assert.equal(await ask('startWithoutCloud', null), 'ok');
  assert.equal(app.status().phase, 'firstManager');
  assert.equal(await ask('addFirstManager', { staffId: owner, name: 'Test owner', pin }), 'ok');
  assert.equal(await ask('signIn', proof), 'ok');
  assert.equal(await ask('startShift', { shiftId: createUuidV7(new Date()), openingPaisa: rupees(5_000) }), 'ok');
});
afterEach(async () => {
  await app.close();
  counter.close();
  await shop.close();
});

/** Asks the app as the screen does. A refusal of the cloud and one of the PC both come back as their code. */
async function ask(name: Action, input: unknown): Promise<string> {
  const answer = await runAction(app, name, input, (_name, error) => {
    throw error;
  });
  if (!answer.ok) return answer.code;
  const { value } = answer;
  return value && typeof value === 'object' && 'code' in value ? String(value.code) : 'ok';
}
const saveCashier = (changes: object = {}): Promise<string> => {
  const form = { staffId: cashier, name: 'Test cashier', role: 'cashier', isActive: true, newPin: '4826' };
  return ask('saveStaff', { ...form, manager: proof, ...changes });
};
async function sell(count: number): Promise<void> {
  for (let index = 0; index < count; index += 1) assert.equal(await ask('saveOrder', makeOrder()), 'ok');
}
async function reopen(): Promise<void> {
  await app.close();
  counter.restart();
  app = new CounterApp(counter.database, counter.keeper);
  await app.connect();
}
const serverCode = (): Promise<string> => makeSetupCode(shop, 'counter');
async function untilSynced(orders: number): Promise<void> {
  for (let tries = 0; tries < 200 && app.status().sync.connection !== 'online'; tries += 1) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  const { waiting, needsReview } = readSyncStatus(counter.database);
  assert.deepEqual({ waiting, needsReview }, { waiting: 0, needsReview: 0 });
  const total = 'SELECT count(*)::int AS orders, sum(total_paisa)::int AS paisa FROM orders';
  const here = counter.database.prepare('SELECT count(*) AS orders, sum(total_paisa) AS paisa FROM orders').get();
  assert.deepEqual(await shop.cloud.rows(total), [here]);
  assert.equal((here as { orders: number }).orders, orders);
}

test('a PC sells alone, and later everything goes to a cloud with the right people', async () => {
  assert.equal(app.status().sync.connection, 'none');
  assert.equal(await saveCashier(), 'ok');
  assert.equal(await ask('signIn', { staffId: cashier, pin: '4826' }), 'ok');
  await sell(30);
  assert.equal(await ask('connectLater', { address: shop.address, code: '0000000000' }), 'staffNotAllowed');
  await reopen();
  assert.equal(app.status().phase, 'locked');
  assert.equal(await ask('signIn', proof), 'ok');
  // Somebody who left before the cloud came is still the one who sold those orders.
  assert.equal(await saveCashier({ isActive: false, newPin: null }), 'ok');
  await sell(5);
  assert.equal(await ask('connectLater', { address: shop.address, code: await serverCode() }), 'ok');
  await untilSynced(35);
  assert.equal(app.status().sync.connection, 'online');
  const { numberSeries } = readDevice(counter.database);
  assert.deepEqual(
    await shop.cloud.rows(
      `SELECT s.name, s.is_active, count(*)::int AS orders FROM orders o
       JOIN staff s ON s.staff_id = o.created_by GROUP BY 1, 2 ORDER BY 1`,
    ),
    [
      { name: 'Test cashier', is_active: false, orders: 30 },
      { name: 'Test owner', is_active: true, orders: 5 },
    ],
  );
  assert.deepEqual(await shop.cloud.rows('SELECT number_series, status FROM devices'), [
    { number_series: numberSeries, status: 'active' },
  ]);
  // The PIN that was typed before the cloud came works on phones too.
  assert.deepEqual(await shop.cloud.rows('SELECT name FROM staff WHERE phone_pin_hash IS NOT NULL ORDER BY name'), [
    { name: 'Test cashier' },
    { name: 'Test owner' },
  ]);
  // From now on the cloud decides about staff, and it knows the manager's PIN.
  assert.equal(await saveCashier({ newPin: '7391' }), 'ok');
  assert.equal(await shop.cloud.count('staff_changes'), 1);
  await reopen();
  assert.equal(await ask('signIn', proof), 'ok');
});

test('the rules for staff are the same without a cloud', async () => {
  assert.equal(await saveCashier({ manager: { staffId: owner, pin: '111111' } }), 'pinWrong');
  assert.equal(await saveCashier({ newPin: '1234' }), 'pinTooEasy');
  assert.equal(await saveCashier(), 'ok');
  assert.equal(await saveCashier({ staffId: createUuidV7(new Date()) }), 'pinInUse');
  const self = { staffId: owner, name: 'Test owner', role: 'manager', isActive: false, newPin: null };
  assert.equal(await saveCashier(self), 'lastManager');
  const second = { staffId: createUuidV7(new Date()), name: 'Second owner', pin: '720518' };
  assert.notEqual(await ask('addFirstManager', second), 'ok');
  await ask('signOut', null);
  assert.notEqual(await ask('addFirstManager', second), 'ok');
  assert.equal(app.status().people.length, 2);
  assert.equal(await ask('startWithoutCloud', null), 'setupNotPossible');
});

test('a cut at every step of connecting makes one device, also when staff change in between', async () => {
  const cuts: Cut[] = [
    { at: 'connect' },
    { at: 'request', afterBytes: 300 },
    { at: 'answerLost' },
    { at: 'answer', afterBytes: 100 },
  ];
  const waitingCuts = [...cuts];
  const proxy = await startCutProxy(shop.port, () => waitingCuts.shift() ?? null);
  const input = { address: proxy.address, code: await serverCode() };
  await sell(3);
  for (const cut of cuts) {
    assert.notEqual(await ask('connectLater', input), 'ok', JSON.stringify(cut));
    assert.equal(app.status().sync.connection, 'none');
    await reopen();
    assert.equal(await ask('signIn', proof), 'ok');
  }
  // The cloud already has this PC, but the PC doesn't know it and goes on alone with a new person.
  assert.equal(await shop.cloud.count('devices'), 1);
  assert.equal(await saveCashier(), 'ok');
  assert.equal(await ask('signIn', { staffId: cashier, pin: '4826' }), 'ok');
  await sell(2);
  assert.equal(await ask('signIn', proof), 'ok');
  assert.equal(await ask('connectLater', input), 'ok');
  await untilSynced(5);
  assert.equal(await shop.cloud.count('devices'), 1);
  assert.equal(await shop.cloud.count('staff'), 2);
  await app.close();
  await proxy.close();
});

test('a cloud that is in use, a wrong code and a wrong address change nothing', async () => {
  await sell(2);
  const other = new NewCounter();
  await other.setUp(shop.address, await serverCode());
  await other.addPerson(shop.address, { name: 'Other owner', role: 'manager', pin: '914206' }, null);
  const code = await serverCode();
  assert.equal(await ask('connectLater', { address: shop.address, code }), 'staffInCloud');
  assert.equal(await ask('connectLater', { address: shop.address, code: '0000000000' }), 'setupCodeInvalid');
  assert.equal(await ask('connectLater', { address: 'http://example.com', code }), 'addressInvalid');
  assert.equal(await shop.cloud.count('devices'), 1);
  assert.equal(await shop.cloud.count('staff'), 1);
  assert.equal(app.status().sync.connection, 'none');
  await sell(1);
  // The refused code was not used up.
  const third = new NewCounter();
  assert.equal((await third.setUp(shop.address, code)).kind, 'ready');
  other.close();
  third.close();
});

test('a backup of a PC that works alone is put back and then connected', async () => {
  await sell(4);
  const { numberSeries } = readDevice(counter.database);
  const backup = await counter.backUp();
  await app.close();
  await counter.restore(backup, owner, pin);
  app = new CounterApp(counter.database, counter.keeper);
  assert.equal(app.status().sync.connection, 'none');
  assert.notEqual(readDevice(counter.database).numberSeries, numberSeries);
  assert.equal(await ask('signIn', proof), 'ok');
  await sell(2);
  assert.equal(await ask('connectLater', { address: shop.address, code: await serverCode() }), 'ok');
  await untilSynced(6);
  assert.deepEqual(await shop.cloud.rows('SELECT status FROM devices ORDER BY status'), [
    { status: 'active' },
    { status: 'replaced' },
  ]);
});
