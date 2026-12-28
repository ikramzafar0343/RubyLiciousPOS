import assert from 'node:assert/strict';
import { pbkdf2Sync } from 'node:crypto';
import { createUuidV7 } from '@ruby/business-rules';
import {
  devicePaths,
  phonePaths,
  phonePinHashSettings,
  staffPaths,
  syncPaths,
  type PhoneStaffList,
  type Problem,
  type SetupResponse,
} from '@ruby/contracts';
import { connectToCloud } from '@ruby/desktop-backend';
import { afterEach, beforeEach, test } from 'vitest';
import { NewCounter } from './support/newCounter.ts';
import { askAsPhone, cookieOf, makeSetupCode } from './support/phoneRequests.ts';
import { roomyLimits, Shop } from './support/shop.ts';

const feed = `${syncPaths.changes}?after=0&mark=&limit=50`;
const codeOf = async (response: Response): Promise<string> => ((await response.json()) as Problem).code;
let shop: Shop;
beforeEach(async () => {
  shop = await Shop.open(roomyLimits);
});
afterEach(() => shop.close());

const newLogin = async (): Promise<string> =>
  cookieOf(await askAsPhone(shop, phonePaths.login, { body: { isNew: true } }));

test('a phone gets its login in a cookie that the page cannot read, and a code turns it into a phone', async () => {
  const login = await askAsPhone(shop, phonePaths.login, { body: { isNew: false } });
  assert.equal(login.status, 200);
  assert.match(
    login.headers.get('set-cookie') ?? '',
    /^__Host-ruby-device=[\w-]{43}; Path=\/; Max-Age=34560000; Secure; HttpOnly; SameSite=Strict$/,
  );
  assert.deepEqual(await login.json(), { status: 'ready' }, 'the login itself is not in the answer');
  assert.equal(login.headers.get('cache-control'), 'no-store');
  const cookie = cookieOf(login);
  assert.equal((await askAsPhone(shop, feed, { cookie })).status, 401, 'a login without a code opens nothing');

  const code = await makeSetupCode(shop, 'phone', 'Phone 1');
  const first = await askAsPhone(shop, phonePaths.setup, { body: { code }, cookie });
  assert.equal(first.status, 200);
  const phone = (await first.json()) as SetupResponse;
  assert.equal(phone.numberSeries, 'M1');
  // The answer was lost, the app was opened again, and the same code is sent with the same login.
  const renewed = await askAsPhone(shop, phonePaths.login, { body: { isNew: false }, cookie });
  assert.equal(cookieOf(renewed), cookie, 'a present login is renewed, never replaced');
  const again = await askAsPhone(shop, phonePaths.setup, { body: { code }, cookie });
  assert.deepEqual(await again.json(), phone);
  assert.equal(await shop.cloud.count('devices'), 1);
  assert.equal((await askAsPhone(shop, feed, { cookie })).status, 200);

  // A stolen code is worth nothing on another phone.
  const stolen = await askAsPhone(shop, phonePaths.setup, { body: { code }, cookie: await newLogin() });
  assert.deepEqual([stolen.status, await codeOf(stolen)], [403, 'setupCodeInvalid']);
});

test('a counter code does not work on a phone, and a phone code does not work on a counter', async () => {
  const cookie = await newLogin();
  const counterCode = await makeSetupCode(shop, 'counter');
  const onPhone = await askAsPhone(shop, phonePaths.setup, { body: { code: counterCode }, cookie });
  assert.deepEqual([onPhone.status, await codeOf(onPhone)], [403, 'setupCodeInvalid']);
  const phoneCode = await makeSetupCode(shop, 'phone');
  const body = { code: phoneCode, credentialHash: 'a'.repeat(64) };
  const onCounter = await askAsPhone(shop, devicePaths.setup, { body });
  assert.deepEqual([onCounter.status, await codeOf(onCounter)], [403, 'setupCodeInvalid']);
  assert.equal(await shop.cloud.count('devices'), 0);
});

test('a request that another website started is refused, also with the right cookie', async () => {
  const cookie = await newLogin();
  const code = await makeSetupCode(shop, 'phone');
  await askAsPhone(shop, phonePaths.setup, { body: { code }, cookie });
  for (const site of ['cross-site', 'same-site', 'none', null]) {
    const answers = [
      await askAsPhone(shop, feed, { cookie, site }),
      await askAsPhone(shop, syncPaths.entries, { body: { deviceTime: '', entries: [] }, cookie, site }),
      await askAsPhone(shop, phonePaths.login, { body: { isNew: true }, site }),
      await askAsPhone(shop, phonePaths.setup, { body: { code }, cookie, site }),
    ];
    for (const answer of answers) assert.deepEqual([answer.status, await codeOf(answer)], [403, 'wrongSite']);
  }
});

test('a blocked phone is shut out at once', async () => {
  const cookie = await newLogin();
  const code = await makeSetupCode(shop, 'phone');
  await askAsPhone(shop, phonePaths.setup, { body: { code }, cookie });
  await shop.cloud.rows("UPDATE devices SET status = 'blocked'");
  for (const path of [feed, phonePaths.staff, staffPaths.staff]) {
    const answer = await askAsPhone(shop, path, { cookie });
    assert.deepEqual([answer.status, await codeOf(answer)], [403, 'deviceBlocked']);
  }
});

test('a PIN set on the counter also works on phones, and an old PIN never stays valid there', async () => {
  await shop.cloud.rows('DELETE FROM staff');
  const counter = new NewCounter();
  try {
    await counter.setUp(shop.address, await makeSetupCode(shop, 'counter'));
    const person = { name: 'Test owner', role: 'manager', pin: '583021' } as const;
    const { staffId } = await counter.addPerson(shop.address, person, null);
    const cookie = await newLogin();
    await askAsPhone(shop, phonePaths.setup, { body: { code: await makeSetupCode(shop, 'phone') }, cookie });
    const readList = async (): Promise<PhoneStaffList> =>
      (await (await askAsPhone(shop, phonePaths.staff, { cookie })).json()) as PhoneStaffList;

    const saved = (await readList()).staff[0]?.phonePin;
    assert.ok(saved);
    const { rounds, hashBytes } = phonePinHashSettings;
    const hash = pbkdf2Sync('583021', Buffer.from(saved.salt, 'hex'), rounds, hashBytes, 'sha256').toString('hex');
    assert.equal(saved.hash, hash);
    assert.ok(!JSON.stringify(await readList()).includes('"pin"'), 'the hash of the counters is not given to phones');

    // An older counter app changes the PIN and does not know about phones.
    const cloud = await connectToCloud(counter.database, counter.keeper, shop.address);
    const { staffVersion } = await readList();
    const staff = { staffId, name: 'Test owner', role: 'manager', isActive: true } as const;
    const pin = { salt: '0'.repeat(32), hash: '1'.repeat(64) };
    const manager = { staffId, pin: '583021' };
    const signal = new AbortController().signal;
    const change = { mutationId: createUuidV7(new Date()), baseVersion: staffVersion, manager };
    const alone = await cloud.changeStaff({ ...change, staff: { ...staff, pin: null, phonePin: pin } }, signal);
    assert.equal('code' in alone && alone.code, 'pinMissing');
    assert.equal((await cloud.changeStaff({ ...change, staff: { ...staff, pin } }, signal)).kind, 'ok');
    assert.equal((await readList()).staff[0]?.phonePin, null);
  } finally {
    counter.close();
  }
});
