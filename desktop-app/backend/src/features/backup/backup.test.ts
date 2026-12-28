import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import SqliteDriver from 'better-sqlite3';
import { afterEach, beforeEach, test } from 'vitest';
import { openDatabase, readDevice, readPreviousDevices } from '@ruby/desktop-database';
import { makeOrder, testStaffId } from '../../../test-support/orderFixtures.ts';
import { hashPin } from '../../security/pinHash.ts';
import { saveNewOrder } from '../orders/saveNewOrder.ts';
import { backupName, findOldBackups, readBackupNames } from './backupFiles.ts';
import { Backups } from './backups.ts';
import { openSafely } from './openSafely.ts';
import { finishRestore, RestoreAttempt } from './restoreBackup.ts';

const managerId = '01900000-0000-7000-8000-00000000000b';
let folder: string;
let database: ReturnType<typeof openDatabase>;
let backups: Backups;

beforeEach(async () => {
  folder = mkdtempSync(join(tmpdir(), 'ruby-pos-backup-'));
  database = openDatabase(join(folder, 'pos.db'));
  database.exec(
    `INSERT INTO device (only_row, device_id, number_series, day_end_minutes, restaurant_name, encrypted_login)
     VALUES (1, '01900000-0000-7000-8000-0000000000d1', 'D1', 240, 'Test restaurant', x'01')`,
  );
  database.exec("UPDATE counter_settings SET printer_name = 'Test printer'");
  const pin = await hashPin('583021');
  const add = database.prepare(
    'INSERT INTO staff (staff_id, name, role, is_active, pin_salt, pin_hash) VALUES (?, ?, ?, 1, ?, ?)',
  );
  add.run(testStaffId, 'Test cashier', 'cashier', pin.salt, pin.hash);
  add.run(managerId, 'Test owner', 'manager', pin.salt, pin.hash);
  backups = newBackups(null);
});
afterEach(async () => {
  await backups.stop();
  database.close();
  rmSync(folder, { recursive: true });
});

const newBackups = (secondFolder: string | null): Backups =>
  new Backups({
    databasePath: join(folder, 'pos.db'),
    folder: join(folder, 'backups'),
    readSecondFolder: () => secondFolder,
  });
const sell = (count: number): void => {
  for (let index = 0; index < count; index += 1) saveNewOrder(database, makeOrder(), testStaffId, new Date());
};
const countIn = (path: string): unknown => {
  const file = new SqliteDriver(path, { readonly: true });
  try {
    return file.prepare('SELECT count(*) FROM orders').pluck().get();
  } finally {
    file.close();
  }
};
const newest = (): string => join(folder, 'backups', backups.list()[0]?.name ?? 'none');

test('a backup holds every saved order, also while new ones are being sold', async () => {
  sell(20);
  const making = backups.make('shift');
  while (backups.status().isRunning) {
    sell(1);
    await new Promise((resolve) => setImmediate(resolve));
  }
  await making;
  assert.equal(backups.status().problem, null);
  assert.ok(Number(countIn(newest())) >= 20);
  assert.deepEqual(
    readdirSync(join(folder, 'backups')).filter((name) => !name.endsWith('-shift.db')),
    [],
    'no unfinished or helper file stays',
  );
});

test('the second copy goes to the chosen folder, and a missing disk is shown and not created', async () => {
  const second = join(folder, 'usb');
  backups = newBackups(second);
  await backups.make('manual');
  assert.equal(backups.status().secondCopy, 'failed');
  assert.equal(existsSync(second), false);
  assert.equal(backups.status().problem, null, 'the first copy was still made');

  mkdirSync(second);
  await backups.make('daily');
  assert.equal(backups.status().secondCopy, 'sameDisk', 'this folder is on the same disk, and the app says so');
  const [name = ''] = readdirSync(second);
  assert.deepEqual(readFileSync(join(second, name)), readFileSync(join(folder, 'backups', name)));
});

test('damaged data gives no backup, and the older backups stay', async () => {
  sell(3);
  await backups.make('manual');
  const before = backups.list();
  database.close();
  const path = join(folder, 'pos.db');
  const bytes = readFileSync(path);
  bytes.fill(0x7a, 8_192, 40_960);
  writeFileSync(path, bytes);
  await backups.make('daily');
  assert.notEqual(backups.status().problem, null);
  assert.deepEqual(backups.list(), before);
  database = new SqliteDriver(':memory:');
});

test('the newest of 14 days and 8 weeks are kept, and other files are never touched', () => {
  const start = Date.UTC(2026, 0, 1, 12);
  const names = Array.from({ length: 200 }, (_, index) =>
    backupName(new Date(start + index * 12 * 3_600_000), index % 2 === 0 ? 'daily' : 'shift'),
  );
  const old = new Set(findOldBackups([...names, 'holiday.db', 'pos.db', 'pos-20260101T120000Z-daily.db.txt']));
  const kept = readBackupNames(names.filter((name) => !old.has(name)));
  assert.equal(kept[0]?.name, names.at(-1), 'the newest always stays');
  const days = new Set(kept.map(({ madeAt }) => madeAt.toDateString()));
  assert.ok(days.size >= 14 && kept.length <= 14 + 8, `${kept.length} kept`);
  const oldest = kept.at(-1)?.madeAt.getTime() ?? 0;
  const newestTime = kept[0]?.madeAt.getTime() ?? 0;
  assert.ok(newestTime - oldest >= 42 * 86_400_000, 'the weekly ones go back about 8 weeks');
  for (const name of ['holiday.db', 'pos.db', 'pos-20260101T120000Z-daily.db.txt']) assert.equal(old.has(name), false);
});

test('a restore needs a manager, gives a new identity and keeps the old data', async () => {
  sell(3);
  await backups.make('manual');
  const backup = newest();
  sell(2);
  database.exec(`INSERT INTO unfinished_cart VALUES (1, '{}')`);

  const attempt = new RestoreAttempt(folder, backup);
  assert.deepEqual(
    { ...attempt.preview, lastOrderAt: attempt.preview.lastOrderAt !== null },
    {
      restaurantName: 'Test restaurant',
      numberSeries: 'D1',
      orders: 3,
      lastOrderAt: true,
      managers: [{ staffId: managerId, name: 'Test owner', role: 'manager' }],
    },
  );
  assert.equal((await attempt.approve(managerId, '111111')).kind, 'pinWrong');
  await assert.rejects(attempt.approve(testStaffId, '583021'), { code: 'managerNeeded' });
  assert.equal(countIn(join(folder, 'pos.db')), 5, 'the live data is untouched until the PIN is right');
  assert.equal((await attempt.approve(managerId, '583021')).kind, 'signedIn');

  database.close();
  assert.equal(finishRestore(folder, new Date()), true);
  assert.equal(finishRestore(folder, new Date()), false, 'a second start changes nothing');
  database = openDatabase(join(folder, 'pos.db'));
  const device = readDevice(database);
  assert.notEqual(device.numberSeries, 'D1');
  assert.equal(readPreviousDevices(database)[0]?.numberSeries, 'D1');
  const first = saveNewOrder(database, makeOrder(), testStaffId, new Date());
  assert.equal(first.orderNumber, `${device.numberSeries}-001`);
  const entry = database.prepare('SELECT sequence FROM sync_outbox WHERE device_id = ?').get(device.deviceId);
  assert.deepEqual(entry, { sequence: 1 });
  const states = database.prepare('SELECT DISTINCT state FROM print_jobs WHERE order_id <> ?').pluck();
  assert.deepEqual(states.all(makeOrder().orderId).includes('unknown'), true, 'old tickets do not print by themselves');

  const [kept = ''] = readdirSync(join(folder, 'replaced'));
  assert.equal(countIn(join(folder, 'replaced', kept, 'pos.db')), 5, 'the replaced data is still there');
});

test('a file that is not a backup is refused with plain words', () => {
  const file = join(folder, 'photo.db');
  writeFileSync(file, 'this is not a database, only some text that is long enough');
  assert.throws(() => new RestoreAttempt(folder, file), { code: 'backupUnreadable' });
  const empty = openDatabase(join(folder, 'empty.db'));
  empty.close();
  assert.throws(() => new RestoreAttempt(folder, join(folder, 'empty.db')), { code: 'backupEmpty' });
});

test('an update of the tables makes a backup first, and a failed update puts it back', async () => {
  sell(2);
  database.exec('DELETE FROM schema_migrations WHERE number = 11');
  database.close();
  // Running migration 11 a second time fails, because its columns are already there.
  await assert.rejects(openSafely(folder, new Date()), /duplicate column/);
  const [made] = readBackupNames(readdirSync(join(folder, 'backups')));
  assert.ok(made?.name.endsWith('-update.db'));
  assert.equal(countIn(join(folder, 'pos.db')), 2);
  database = new SqliteDriver(join(folder, 'pos.db'));
  assert.equal(database.prepare('SELECT max(number) FROM schema_migrations').pluck().get(), 10);
});
