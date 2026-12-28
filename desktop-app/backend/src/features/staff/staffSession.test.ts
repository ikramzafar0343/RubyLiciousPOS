import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { StaffRole } from '@ruby/business-rules';
import type { SavedPin } from '@ruby/contracts';
import { applyStaffList } from '@ruby/desktop-database';
import { afterEach, beforeAll, beforeEach, test } from 'vitest';
import { openTestDatabase, readRows, testStaffId, type TestDatabase } from '../../../test-support/orderFixtures.ts';
import { hashPin } from '../../security/pinHash.ts';
import { prepareStaffChange } from './staffChanges.ts';
import { StaffSession } from './staffSession.ts';

const rightPin = '5830';
const wrongPin = '5831';
let savedPin: SavedPin;
let folder: string;
let database: TestDatabase;
let nowMs: number;
let session: StaffSession;
const now = (): Date => new Date(nowMs);
const wait = (seconds: number): void => void (nowMs += seconds * 1_000);

beforeAll(async () => {
  savedPin = await hashPin(rightPin);
});
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'ruby-pos-staff-'));
  database = openTestDatabase(join(folder, 'pos.db'));
  nowMs = Date.parse('2026-12-28T09:00:00.000Z');
  setStaff();
  session = new StaffSession(database, now);
});
afterEach(() => {
  database.close();
  rmSync(folder, { recursive: true });
});

const setStaff = (changes: { isActive?: boolean; pin?: SavedPin; role?: StaffRole } = {}): void =>
  applyStaffList(database, {
    staffVersion: 'ab'.repeat(32),
    staff: [{ staffId: testStaffId, name: 'Test cashier', role: 'cashier', isActive: true, pin: savedPin, ...changes }],
  });
const actions = (): unknown[] =>
  readRows(database, 'SELECT action FROM activity_log ORDER BY rowid').map((row) => row['action']);

test('the right PIN signs in, and the PIN is stored nowhere', async () => {
  assert.throws(() => session.requireStaff(), { code: 'notSignedIn' });
  assert.equal((await session.signIn(testStaffId, wrongPin)).kind, 'pinWrong');
  assert.equal((await session.signIn(testStaffId, rightPin)).kind, 'signedIn');
  assert.equal(session.requireStaff().staffId, testStaffId);
  session.signOut();
  assert.equal(session.staff(), null);
  assert.deepEqual(actions(), ['pinWrong', 'staffSignedIn', 'staffSignedOut']);
  const everything = JSON.stringify([
    readRows(database, 'SELECT * FROM staff'),
    readRows(database, 'SELECT * FROM activity_log'),
  ]);
  assert.ok(!everything.includes(`"${rightPin}"`) && !everything.includes(`"${wrongPin}"`));
});

test('five wrong PINs lock, the wait grows, and a restart does not end it', async () => {
  for (let attempt = 1; attempt <= 4; attempt += 1) {
    assert.deepEqual(await session.signIn(testStaffId, wrongPin), { kind: 'pinWrong', waitSeconds: 0 });
  }
  assert.deepEqual(await session.signIn(testStaffId, wrongPin), { kind: 'pinWrong', waitSeconds: 30 });
  wait(10);
  database.close();
  database = openTestDatabase(join(folder, 'pos.db'));
  session = new StaffSession(database, now);
  assert.deepEqual(await session.signIn(testStaffId, rightPin), { kind: 'locked', waitSeconds: 20 });
  wait(20);
  assert.deepEqual(await session.signIn(testStaffId, wrongPin), { kind: 'pinWrong', waitSeconds: 60 });
  wait(60);
  assert.equal((await session.signIn(testStaffId, rightPin)).kind, 'signedIn');
  assert.deepEqual(await session.signIn(testStaffId, wrongPin), { kind: 'pinWrong', waitSeconds: 0 });
  assert.equal(actions().filter((action) => action === 'pinLocked').length, 2);
});

test('many guesses sent together are all counted', async () => {
  const results = await Promise.allSettled(Array.from({ length: 12 }, () => session.signIn(testStaffId, wrongPin)));
  const kinds = results.map((result) => (result.status === 'fulfilled' ? result.value.kind : 'failed'));
  assert.deepEqual([kinds.filter((kind) => kind === 'pinWrong').length, kinds.at(-1)], [5, 'locked']);
});

test('moving the clock back does not lock a person out for a day', async () => {
  for (let attempt = 1; attempt <= 5; attempt += 1) await session.signIn(testStaffId, wrongPin);
  wait(-86_400);
  assert.deepEqual(await session.signIn(testStaffId, rightPin), { kind: 'locked', waitSeconds: 30 });
  wait(30);
  assert.equal((await session.signIn(testStaffId, rightPin)).kind, 'signedIn');
});

test('the screen locks after 5 quiet minutes, and touching it in time keeps it open', async () => {
  await session.signIn(testStaffId, rightPin);
  wait(299);
  session.touch();
  wait(299);
  assert.equal(session.staff()?.staffId, testStaffId);
  wait(1);
  session.touch();
  assert.equal(session.staff(), null, 'a touch must not open a locked screen');
  assert.throws(() => session.requireStaff(), { code: 'notSignedIn' });
  assert.equal(actions().at(-1), 'screenLocked');
});

test('a removed person is out at once, and a new PIN from the cloud ends the wait', async () => {
  await session.signIn(testStaffId, rightPin);
  setStaff({ isActive: false });
  assert.throws(() => session.requireStaff(), { code: 'notSignedIn' });
  await assert.rejects(session.signIn(testStaffId, rightPin), { code: 'staffNotAllowed' });

  setStaff();
  for (let attempt = 1; attempt <= 5; attempt += 1) await session.signIn(testStaffId, wrongPin);
  setStaff();
  assert.equal((await session.signIn(testStaffId, rightPin)).kind, 'locked', 'the same PIN keeps the wait');
  setStaff({ pin: await hashPin('4826') });
  assert.equal((await session.signIn(testStaffId, '4826')).kind, 'signedIn');
});

test('a PIN changed during the check does not sign in with the old one', async () => {
  const signingIn = session.signIn(testStaffId, rightPin);
  setStaff({ pin: { salt: 'ab'.repeat(16), hash: 'cd'.repeat(32) } });
  assert.equal((await signingIn).kind, 'pinWrong');
  assert.equal(session.staff(), null);
});

const personTwo = {
  staffId: '01900000-0000-7000-8000-000000000002',
  name: ' Test two ',
  role: 'cashier',
  isActive: true,
} as const;

test('a PIN that is easy or already used is refused before anything is sent', async () => {
  setStaff({ role: 'manager' });
  await session.signIn(testStaffId, rightPin);
  await assert.rejects(prepareStaffChange(database, session, { ...personTwo, newPin: '1234' }), { code: 'pinTooEasy' });
  await assert.rejects(
    prepareStaffChange(database, session, { ...personTwo, newPin: rightPin }),
    (error: Error & { code?: string }) => error.code === 'pinInUse' && !error.message.includes('Test cashier'),
  );
  await assert.rejects(prepareStaffChange(database, session, { ...personTwo, newPin: null }), { code: 'pinMissing' });
  const change = await prepareStaffChange(database, session, { ...personTwo, newPin: '4826' });
  assert.deepEqual([change.baseVersion, change.staff.name], ['ab'.repeat(32), 'Test two']);
  assert.ok(!JSON.stringify(change.staff.pin).includes('4826'));
});

test('the "already used" answer cannot be used to find PINs', async () => {
  const guess = () => prepareStaffChange(database, session, { ...personTwo, newPin: rightPin });
  await assert.rejects(guess(), { code: 'notSignedIn' });
  await session.signIn(testStaffId, rightPin);
  await assert.rejects(guess(), { code: 'staffNotAllowed' });
  setStaff({ role: 'manager' });
  for (let attempt = 1; attempt <= 5; attempt += 1) await assert.rejects(guess(), { code: 'pinInUse' });
  await assert.rejects(guess(), { code: 'notSignedIn' });
  assert.equal(actions().filter((action) => action === 'pinInUse').length, 5);
});

test('questions sent together are answered one at a time', async () => {
  setStaff({ role: 'manager' });
  await session.signIn(testStaffId, rightPin);
  const together = Array.from({ length: 30 }, () =>
    prepareStaffChange(database, session, { ...personTwo, newPin: rightPin }).catch(
      (error: unknown) => (error as { code?: string }).code,
    ),
  );
  const answers = await Promise.all(together);
  assert.equal(answers.filter((answer) => answer === 'pinInUse').length, 1);
  assert.equal(answers.filter((answer) => answer === 'staffChangeRunning').length, 29);
});
