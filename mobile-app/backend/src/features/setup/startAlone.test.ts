import assert from 'node:assert/strict';
import { createUuidV7 } from '@ruby/business-rules';
import { makeOrder } from '@ruby/orders/test-support';
import { afterEach, beforeEach, test } from 'vitest';
import { TestPhone } from '../../../test-support/testPhone.ts';

const owner = { staffId: createUuidV7(new Date()), pin: '583021' };
const cashier = { staffId: createUuidV7(new Date()), pin: '4826' };
const ownerForm = { staffId: owner.staffId, name: 'Test owner', role: 'manager', isActive: true } as const;
const cashierForm = { staffId: cashier.staffId, name: 'Test cashier', role: 'cashier', isActive: true } as const;

let phone: TestPhone;
beforeEach(async () => {
  phone = await TestPhone.install(() => Promise.reject(new Error('A phone that works alone asks no server')));
  await phone.do('startAlone', null);
});
afterEach(() => phone.close());

const addOwner = () => phone.do('saveStaff', { form: { ...ownerForm, newPin: owner.pin }, manager: null });
const addCashier = () => phone.do('saveStaff', { form: { ...cashierForm, newPin: cashier.pin }, manager: owner });
const phase = async (): Promise<string> => (await phone.do('readStatus', null)).phase;

test('a phone starts without a cloud, sells for days, and keeps every sale for a cloud that comes later', async () => {
  const { phase: first, sync, phoneName } = await phone.do('readStatus', null);
  assert.deepEqual([first, sync.connection, sync.problem], ['firstManager', 'none', null]);
  assert.match(phoneName ?? '', /^[ABCEFGHJKNP-Z][1-9][0-9]?$/);
  await addOwner();
  await phone.do('signIn', owner);
  await addCashier();
  await phone.do('signIn', cashier);
  await phone.do('startShift', { shiftId: createUuidV7(new Date()), openingPaisa: 500_000 as never });
  for (let count = 0; count < 5; count += 1) await phone.do('saveOrder', makeOrder());
  await phone.reopen();
  await phone.app.connect();
  phone.wait(40 * 24 * 60 * 60);
  await phone.app.tidyUp();
  assert.equal(await phase(), 'locked');
  assert.equal((await phone.do('readStatus', null)).sync.connection, 'none');
  const kept = await phone.read(async (tables) => [
    (await tables.all('orders')).length,
    (await tables.all('outbox')).filter(({ entry }) => entry.kind === 'orderCreated').length,
  ]);
  assert.deepEqual(kept, [5, 5], 'nothing is removed before a cloud has it');
  assert.equal(await phone.fails('startAlone', null), 'setupNotPossible');
});

test('the first person must be a manager, and nobody can add a second first manager', async () => {
  const wrongRole = { ...cashierForm, newPin: cashier.pin };
  assert.equal(await phone.fails('saveStaff', { form: wrongRole, manager: null }), 'firstMustBeManager');
  for (const [newPin, code] of [
    ['123456', 'pinTooEasy'],
    ['5830', 'pinLengthWrong'],
    [null, 'pinMissing'],
  ] as const) {
    assert.equal(await phone.fails('saveStaff', { form: { ...ownerForm, newPin }, manager: null }), code);
  }
  assert.equal(await phase(), 'firstManager');
  await addOwner();
  assert.equal(await phase(), 'locked');
  const second = { ...ownerForm, staffId: createUuidV7(new Date()), newPin: '720518' };
  assert.equal(await phone.fails('saveStaff', { form: second, manager: null }), 'notSignedIn');
  await phone.do('signIn', owner);
  assert.equal(await phone.fails('saveStaff', { form: second, manager: null }), 'managerNeeded');
  assert.equal(await phone.fails('saveStaff', { form: second, manager: { ...owner, pin: '111111' } }), 'pinWrong');
});

test('the rules for staff are those of the counter', async () => {
  await addOwner();
  await phone.do('signIn', owner);
  await addCashier();
  const save = (form: object) =>
    phone.fails('saveStaff', { form: { ...cashierForm, newPin: null, ...form }, manager: owner });
  assert.equal(await save({ staffId: createUuidV7(new Date()), newPin: cashier.pin }), 'pinInUse');
  assert.equal(await save({ role: 'manager' }), 'pinMissing');
  assert.equal(await save({ name: '  ' }), 'nameInvalid');
  assert.equal(await save({ ...ownerForm, isActive: false }), 'lastManager');
  await phone.do('saveStaff', { form: { ...cashierForm, isActive: false, newPin: null }, manager: owner });
  assert.equal(await phone.fails('signIn', cashier), 'staffNotAllowed');
  assert.equal(await save({}), 'pinMissing', 'a person who comes back needs a new PIN');
  await phone.do('saveStaff', { form: { ...cashierForm, newPin: '7391' }, manager: owner });
  await phone.do('signIn', { ...cashier, pin: '7391' });
  assert.equal(await save({ staffId: createUuidV7(new Date()), newPin: '6284' }), 'staffNotAllowed');
});

test('asking again and again which PINs are in use locks the phone', async () => {
  await addOwner();
  await phone.do('signIn', owner);
  await addCashier();
  const copy = { ...cashierForm, staffId: createUuidV7(new Date()), newPin: cashier.pin };
  for (let tries = 0; tries < 5; tries += 1) {
    assert.equal(await phone.fails('saveStaff', { form: copy, manager: owner }), 'pinInUse');
  }
  assert.equal(await phase(), 'locked');
});

test('a phone with a cloud never changes its own staff list', async () => {
  await phone.close();
  phone = await TestPhone.ready();
  const manager = { staffId: '01900000-0000-7000-8000-000000000002', pin: '583021' };
  await phone.do('signIn', manager);
  const form = { ...cashierForm, newPin: cashier.pin };
  assert.equal(await phone.fails('saveStaff', { form, manager }), 'cloudConnected');
});
