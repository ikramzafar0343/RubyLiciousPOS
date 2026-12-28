import assert from 'node:assert/strict';
import { createUuidV7 } from '@ruby/business-rules';
import { addCounterSetupCode } from '@ruby/cloud-database';
import { connectToCloud, prepareStaffChange, type CloudClient } from '@ruby/desktop-backend';
import type { ManagerProof, StaffChangeRequest } from '@ruby/contracts';
import { afterEach, beforeEach, test } from 'vitest';
import { NewCounter } from './support/newCounter.ts';
import { roomyLimits, Shop } from './support/shop.ts';

const never = new AbortController().signal;
let shop: Shop;
let counter: NewCounter;
let cloud: CloudClient;
let manager: ManagerProof;
beforeEach(async () => {
  shop = await Shop.open(roomyLimits);
  await shop.cloud.rows('DELETE FROM staff');
  counter = new NewCounter();
  const client = await shop.cloud.owner.connect();
  await counter.setUp(shop.address, await addCounterSetupCode(client, shop.restaurantId, 'Counter 1'));
  client.release();
  const person = { name: 'Test owner', role: 'manager', pin: '583021' } as const;
  const { staffId } = await counter.addPerson(shop.address, person, null);
  manager = { staffId, pin: person.pin };
  await counter.session.signIn(staffId, person.pin);
  cloud = await connectToCloud(counter.database, counter.keeper, shop.address);
});
afterEach(async () => {
  counter.close();
  await shop.close();
});

const newCashier = async (pin = '4826'): Promise<StaffChangeRequest> => {
  const form = { staffId: createUuidV7(new Date()), name: 'Test cashier', role: 'cashier', isActive: true } as const;
  return { ...(await prepareStaffChange(counter.database, counter.session, { ...form, newPin: pin })), manager };
};
const codeOf = async (request: StaffChangeRequest): Promise<string> => {
  const answer = await cloud.changeStaff(request, never);
  return answer.kind === 'refused' ? answer.code : answer.kind;
};

const cloudVersion = async (): Promise<string> => {
  const [row] = await shop.cloud.rows<{ version: string }>('SELECT staff_version AS version FROM restaurants');
  return row?.version ?? '';
};

test('one staff change sent many times at once is saved once', async () => {
  const request = await newCashier();
  // Four, because the cloud lets at most four unfinished PIN checks for one person wait at a time.
  const answers = await Promise.all(Array.from({ length: 4 }, () => cloud.changeStaff(request, never)));
  answers.push(await cloud.changeStaff(request, never));
  assert.deepEqual(new Set(answers.map((answer) => JSON.stringify(answer))).size, 1);
  assert.deepEqual(answers[0], { kind: 'ok', body: { staffVersion: await cloudVersion() } });
  assert.equal(await shop.cloud.count('staff'), 2);
  assert.equal(await codeOf({ ...request, staff: { ...request.staff, name: 'Other' } }), 'mutationReused');
});

test('a manager who changes their own PIN can still get the lost answer with the old one', async () => {
  const form = { staffId: manager.staffId, name: 'Test owner', role: 'manager', isActive: true } as const;
  const request = {
    ...(await prepareStaffChange(counter.database, counter.session, { ...form, newPin: '740295' })),
    manager,
  };
  assert.equal(await codeOf(request), 'ok');
  assert.equal(await codeOf(request), 'ok');
  assert.equal(await codeOf(await newCashier()), 'pinWrong', 'the old PIN must not work for anything new');
});

test('only a manager with the right PIN can change staff, and only the first manager needs none', async () => {
  const cashier = await newCashier();
  assert.equal(await codeOf(cashier), 'ok');
  await counter.sync(shop.address);
  const change = await newCashier('7391');
  assert.equal(await codeOf({ ...change, manager: null }), 'staffNotAllowed');
  assert.equal(
    await codeOf({ ...change, manager: { staffId: cashier.staff.staffId, pin: '4826' } }),
    'staffNotAllowed',
  );
  assert.equal(await codeOf({ ...change, manager: { ...manager, pin: '583022' } }), 'pinWrong');
  assert.equal(await codeOf({ ...change, manager: { ...manager, staffId: createUuidV7(new Date()) } }), 'pinWrong');
  assert.equal(await shop.cloud.count('staff'), 2);
  assert.equal(await codeOf(change), 'ok');
});

test('the cloud counts wrong PINs itself, also when they arrive together', async () => {
  const wrong = { ...(await newCashier()), manager: { ...manager, pin: '583022' } };
  const answers = await Promise.all(Array.from({ length: 9 }, () => codeOf(wrong)));
  assert.equal(answers.filter((answer) => answer === 'pinWrong').length, 5);
  const right = await cloud.changeStaff(await newCashier(), never);
  assert.ok(right.kind === 'refused' && right.code === 'pinLocked');
  assert.ok(right.retryAfterSeconds > 0 && right.retryAfterSeconds <= 30);
  const log = await shop.cloud.rows("SELECT action FROM access_log WHERE action LIKE 'pin%'");
  assert.equal(log.length, 5);
  assert.ok(!JSON.stringify(await shop.cloud.rows('SELECT * FROM access_log')).includes('583022'));
});

test('two changes made on the same old list: the second is refused, so one PIN cannot be given twice', async () => {
  const first = await newCashier('4826');
  const second = await newCashier('4826');
  assert.deepEqual([await codeOf(first), await codeOf(second)], ['ok', 'staffListChanged']);
  await counter.sync(shop.address);
  await assert.rejects(newCashier('4826'), { code: 'pinInUse' });
});

test('the last manager stays, and removed staff cannot sign in after the next sync', async () => {
  const form = { staffId: manager.staffId, name: 'Test owner', role: 'manager', newPin: null } as const;
  const leave = {
    ...(await prepareStaffChange(counter.database, counter.session, { ...form, isActive: false })),
    manager,
  };
  assert.equal(await codeOf(leave), 'lastManager');

  const cashier = await newCashier();
  assert.equal(await codeOf(cashier), 'ok');
  await counter.sync(shop.address);
  const { staffId, name, role } = cashier.staff;
  const removal = { staffId, name, role, isActive: false, newPin: null };
  assert.equal(
    await codeOf({ ...(await prepareStaffChange(counter.database, counter.session, removal)), manager }),
    'ok',
  );
  assert.deepEqual(await counter.sync(shop.address), { kind: 'upToDate' });
  const active = counter.database.prepare('SELECT staff_id AS id FROM staff WHERE is_active = 1').all();
  assert.deepEqual(active, [{ id: manager.staffId }]);
});

test('a person who comes back needs a new PIN, because another person may have the old one now', async () => {
  const cashier = await newCashier();
  assert.equal(await codeOf(cashier), 'ok');
  await counter.sync(shop.address);
  const { staffId, name, role } = cashier.staff;
  const change = async (isActive: boolean, newPin: string | null) => {
    const form = { staffId, name, role, isActive, newPin };
    return codeOf({ ...(await prepareStaffChange(counter.database, counter.session, form)), manager });
  };
  assert.equal(await change(false, null), 'ok');
  await counter.sync(shop.address);
  await assert.rejects(change(true, null), { code: 'pinMissing' });
  const old = { ...(await newCashier('7391')), staff: { staffId, name, role, isActive: true, pin: null } };
  assert.equal(await codeOf(old), 'pinMissing');
  assert.equal(await change(true, '7391'), 'ok');
});

test('a cloud put back from an older copy never leaves a counter with the wrong staff list', async () => {
  const before = await cloudVersion();
  const cashier = await newCashier();
  assert.equal(await codeOf(cashier), 'ok');
  await counter.sync(shop.address);
  // The older copy does not have the cashier, and then one different change is made there.
  await shop.cloud.rows('DELETE FROM staff_changes WHERE staff_version <> $1', [before]);
  await shop.cloud.rows('DELETE FROM access_log WHERE record_id = $1', [cashier.staff.staffId]);
  await shop.cloud.rows('DELETE FROM staff WHERE staff_id = $1', [cashier.staff.staffId]);
  await shop.cloud.rows('UPDATE restaurants SET staff_version = $1', [before]);
  const other = { ...(await newCashier('7391')), baseVersion: before };
  assert.equal(await codeOf(other), 'ok');
  assert.deepEqual(await counter.sync(shop.address), { kind: 'upToDate' });
  const active = counter.database
    .prepare("SELECT staff_id AS id FROM staff WHERE is_active = 1 AND role = 'cashier'")
    .all();
  assert.deepEqual(active, [{ id: other.staff.staffId }]);
});

test('a new role needs a new PIN, because the PINs of the two roles have different lengths', async () => {
  const { staffId } = await counter.addPerson(
    shop.address,
    { name: 'Test cashier', role: 'cashier', pin: '4826' },
    manager,
  );
  const form = { staffId, name: 'Test cashier', isActive: true, newPin: null } as const;
  const prepare = (role: 'cashier' | 'manager') =>
    prepareStaffChange(counter.database, counter.session, { ...form, role });
  await assert.rejects(prepare('manager'), { code: 'pinMissing' });
  assert.equal((await prepare('cashier')).staff.pin, null);
});
