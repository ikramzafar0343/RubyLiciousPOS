import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createSetupCode } from '@ruby/business-rules';
import { addCounterSetupCode } from '@ruby/cloud-database';
import { connectToCloud, type CloudClient } from '@ruby/desktop-backend';
import type { ManagerProof } from '@ruby/contracts';
import { afterEach, beforeEach, test } from 'vitest';
import { startCutProxy } from './support/cutProxy.ts';
import { NewCounter } from './support/newCounter.ts';
import { roomyLimits, Shop } from './support/shop.ts';

const never = new AbortController().signal;
let shop: Shop;
let counters: NewCounter[];
/** The owner's counter and a counter that is later stolen, both set up with the real code. */
let owner: CloudClient;
let stolen: CloudClient;
let stolenId: string;
let manager: ManagerProof;

beforeEach(async () => {
  shop = await Shop.open(roomyLimits);
  await shop.cloud.rows('DELETE FROM staff');
  counters = [];
  const [first, second] = [await readyCounter('Counter 1'), await readyCounter('Counter 2')];
  const person = { name: 'Test owner', role: 'manager', pin: '583021' } as const;
  manager = { staffId: (await first.addPerson(shop.address, person, null)).staffId, pin: person.pin };
  owner = await connectToCloud(first.database, first.keeper, shop.address);
  stolen = await connectToCloud(second.database, second.keeper, shop.address);
  const row = second.database.prepare('SELECT device_id AS id FROM device').get() as { id: string };
  stolenId = row.id;
});
afterEach(async () => {
  for (const counter of counters) counter.close();
  await shop.close();
});

const emptyCounter = (): NewCounter => {
  const counter = new NewCounter();
  counters.push(counter);
  return counter;
};
const codeFromServer = async (name: string): Promise<string> => {
  const client = await shop.cloud.owner.connect();
  try {
    return await addCounterSetupCode(client, shop.restaurantId, name);
  } finally {
    client.release();
  }
};
async function readyCounter(name: string): Promise<NewCounter> {
  const counter = emptyCounter();
  assert.equal((await counter.setUp(shop.address, await codeFromServer(name))).kind, 'ready');
  return counter;
}
const askForCode = async (cloud: CloudClient): Promise<{ code: string; answer: string }> => {
  const code = createSetupCode();
  const codeHash = createHash('sha256').update(code).digest('hex');
  const answer = await cloud.makeSetupCode({ codeHash, kind: 'counter', deviceName: 'Counter 3', manager }, never);
  return { code, answer: answer.kind === 'refused' ? answer.code : answer.kind };
};
const setUpWith = async (code: string): Promise<string> => {
  const answer = await emptyCounter().setUp(shop.address, code);
  return answer.kind === 'ready' ? 'ready' : answer.code;
};
const removeManager = "UPDATE staff SET is_active = false WHERE role = 'manager'";

test('a stolen device that guesses PINs cannot stop the owner from blocking it', async () => {
  const guess = { deviceId: stolenId, manager: { ...manager, pin: '583022' } };
  for (let attempt = 1; attempt <= 5; attempt += 1)
    await stolen.blockDevice({ ...guess, deviceId: manager.staffId }, never);
  const locked = await stolen.blockDevice({ deviceId: manager.staffId, manager }, never);
  assert.ok(locked.kind === 'refused' && locked.code === 'pinLocked');
  assert.equal((await owner.blockDevice({ deviceId: stolenId, manager }, never)).kind, 'ok');
  const after = await stolen.listDevices(never);
  assert.ok(after.kind === 'refused' && after.code === 'deviceBlocked');
});

test('a code stops working when its device is blocked or its manager is removed', async () => {
  const fromStolen = await askForCode(stolen);
  const fromOwner = await askForCode(owner);
  const later = await askForCode(owner);
  assert.equal((await owner.blockDevice({ deviceId: stolenId, manager }, never)).kind, 'ok');
  assert.equal(await setUpWith(fromStolen.code), 'setupCodeInvalid');
  assert.equal(await setUpWith(fromOwner.code), 'ready');
  await shop.cloud.rows(removeManager);
  assert.equal(await setUpWith(later.code), 'setupCodeInvalid');
  assert.equal(await shop.cloud.count('devices'), 3);
});

test('a manager removed while the PIN is being checked can no longer do anything', async () => {
  const asking = [
    askForCode(owner).then((asked) => asked.answer),
    owner.blockDevice({ deviceId: stolenId, manager }, never),
  ];
  // The attempts are counted before the slow PIN check, so this waits until both checks have started.
  const started = 'SELECT 1 FROM pin_attempts WHERE wrong_pins >= 2';
  while ((await shop.cloud.rows(started)).length === 0) await new Promise((resolve) => setTimeout(resolve, 5));
  await shop.cloud.rows(removeManager);
  const [code, block] = await Promise.all(asking);
  assert.equal(code, 'staffNotAllowed');
  assert.ok(typeof block === 'object' && block.kind === 'refused' && block.code === 'staffNotAllowed');
  assert.equal(await shop.cloud.count('device_setup_codes'), 2);
});

test('a double click on setup, with the answer lost, makes one device', async () => {
  const counter = emptyCounter();
  const code = await codeFromServer('Counter 3');
  let cuts = 1;
  const proxy = await startCutProxy(shop.port, () => (cuts-- > 0 ? { at: 'answerLost' } : null));
  const first = counter.setUp(proxy.address, code);
  await assert.rejects(counter.setUp(proxy.address, code), { code: 'setupRunning' });
  assert.equal((await first).kind, 'unknown');
  assert.equal((await counter.setUp(proxy.address, code)).kind, 'ready');
  await proxy.close();
  assert.equal(await shop.cloud.count('devices'), 3);
});

test('a device that is sending sales can be blocked at once', async () => {
  const sync = await shop.cloud.owner.connect();
  try {
    // A sync holds the device first and the restaurant last. The block must wait without holding either.
    await sync.query('BEGIN');
    await sync.query('SELECT 1 FROM devices WHERE device_id = $1 FOR NO KEY UPDATE', [stolenId]);
    const blocking = owner.blockDevice({ deviceId: stolenId, manager }, never);
    const waiting =
      'SELECT 1 FROM pg_locks WHERE NOT granted AND pid IN (SELECT pid FROM pg_stat_activity WHERE datname = current_database())';
    while ((await shop.cloud.rows(waiting)).length === 0) await new Promise((resolve) => setTimeout(resolve, 5));
    await sync.query('SELECT 1 FROM restaurants FOR NO KEY UPDATE NOWAIT');
    await sync.query('COMMIT');
    assert.equal((await blocking).kind, 'ok');
  } finally {
    sync.release();
  }
});
