import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'vitest';
import { cashier, hashPhonePin, manager, TestPhone } from '../../../test-support/testPhone.ts';

let phone: TestPhone;
beforeEach(async () => {
  phone = await TestPhone.ready();
});
afterEach(() => phone.close());
const wrong = { ...cashier, pin: '5831' };

test('five wrong PINs lock, the wait grows, and closing the app does not end it', async () => {
  for (let attempt = 1; attempt <= 4; attempt += 1) {
    assert.deepEqual(await phone.do('signIn', wrong), { kind: 'pinWrong', waitSeconds: 0 });
  }
  assert.deepEqual(await phone.do('signIn', wrong), { kind: 'pinWrong', waitSeconds: 30 });
  phone.wait(10);
  await phone.reopen();
  assert.deepEqual(await phone.do('signIn', cashier), { kind: 'locked', waitSeconds: 20 });
  assert.equal((await phone.do('signIn', manager)).kind, 'signedIn', 'other people are not locked');
  phone.wait(21);
  assert.deepEqual(await phone.do('signIn', wrong), { kind: 'pinWrong', waitSeconds: 60 });
  phone.time = new Date(phone.time.getTime() - 24 * 60 * 60_000);
  assert.deepEqual(await phone.do('signIn', cashier), { kind: 'locked', waitSeconds: 60 }, 'the clock was moved back');
  phone.wait(61);
  assert.equal((await phone.do('signIn', cashier)).kind, 'signedIn');
});

test('the PIN is stored nowhere on the phone', async () => {
  await phone.do('signIn', wrong);
  await phone.do('signIn', cashier);
  const everything = await phone.read(async (tables) =>
    JSON.stringify([await tables.all('staff'), await tables.all('activity'), await tables.all('settings')]),
  );
  assert.ok(!everything.includes(`"${cashier.pin}"`) && !everything.includes(`"${wrong.pin}"`));
});

test('five unused minutes lock the phone and keep the cart, and touching it keeps it open', async () => {
  await phone.do('signIn', cashier);
  const cart = { lines: ['one burger'] };
  await phone.do('saveCart', { cart });
  phone.wait(299);
  await phone.do('touch', null);
  phone.wait(299);
  assert.equal((await phone.do('readStatus', null)).staff?.name, 'Test cashier');
  phone.wait(1);
  assert.equal((await phone.do('readStatus', null)).phase, 'locked');
  await phone.do('touch', null);
  assert.equal(await phone.fails('readMenu', null), 'notSignedIn');
  await phone.do('signIn', cashier);
  assert.deepEqual(await phone.do('readCart', null), cart);
});

test('a person who left, or whose role changed, loses the right at once', async () => {
  await phone.do('signIn', manager);
  await phone.setStaff({ role: 'cashier' });
  const { people } = await phone.do('readStatus', null);
  assert.deepEqual(
    people.map(({ name, hasPin }) => [name, hasPin]),
    [
      ['Test cashier', true],
      ['Test manager', true],
    ],
  );
  await phone.setStaff({ phonePin: null });
  assert.equal(await phone.fails('signIn', cashier), 'staffNotAllowed');
  assert.equal((await phone.do('readStatus', null)).people[0]?.hasPin, false);
  await phone.setStaff({ phonePin: hashPhonePin('4444') });
  assert.equal((await phone.do('signIn', cashier)).kind, 'pinWrong');
  assert.equal((await phone.do('signIn', { ...cashier, pin: '4444' })).kind, 'signedIn');
});
