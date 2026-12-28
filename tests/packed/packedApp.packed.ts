import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterAll, afterEach, beforeAll, test } from 'vitest';
import { startCounter, managerPin } from '../screens/readyCounter.ts';
import { roomyLimits, Shop } from '../support/shop.ts';
import { PackedCounter, waitFor } from './packedCounter.ts';

let shop: Shop;
const counter = new PackedCounter();
beforeAll(async () => {
  shop = await Shop.open(roomyLimits);
});
afterEach(() => {
  assert.deepEqual(counter.errors, []);
});
afterAll(async () => {
  await counter.dispose();
  await shop.close();
});

const databasePath = join(counter.dataFolder, 'pos.db');
function read(sql: string): unknown[] {
  const database = new DatabaseSync(databasePath, { readOnly: true });
  const rows = database.prepare(sql).all();
  database.close();
  return rows.map((row) => Object.values(row)[0]);
}
function change(sql: string, ...values: string[]): void {
  const database = new DatabaseSync(databasePath);
  database.prepare(sql).run(...values);
  database.close();
}
const backupsEnding = (ending: string): string[] => {
  const folder = join(counter.dataFolder, 'backups');
  return existsSync(folder) ? readdirSync(folder).filter((name) => name.endsWith(ending)) : [];
};
/** The app and every helper program that it started. */
function family(processId: number): number[] {
  const rows = execFileSync('ps', ['-eo', 'pid=,ppid='], { encoding: 'utf8' }).trim().split('\n');
  const pairs = rows.map((row) => row.trim().split(/\s+/).map(Number));
  const found = [processId];
  for (const parent of found) found.push(...pairs.filter((pair) => pair[1] === parent).map((pair) => pair[0] ?? 0));
  return found;
}

test('the packed app is set up, sells an order and makes a checked backup', async () => {
  await startCounter(counter, shop);
  await counter.addDish('Zinger Burger', 'Single');
  await counter.button('Exact').click();
  await counter.button('Take cash, Rs 400').click();
  await counter.button('Start next order').click();
  await counter.goTo('Settings');
  await counter.button('Printer and sync').click();
  await counter.button('Back up now').click();
  await waitFor('the backup', () => backupsEnding('-manual.db').length === 1);
  await counter.close();
  assert.deepEqual(read('SELECT count(*) FROM orders'), [1]);
});

test('it opens again with its saved login and data, and opens no network port', async () => {
  counter.start();
  await new Promise((resolve) => setTimeout(resolve, 5_000));
  const ids = family(counter.processId);
  assert.ok(ids.length > 2, 'the app runs with its helper programs');
  const listening = execFileSync('ss', ['-lntuHp'], { encoding: 'utf8' }).split('\n');
  const own = listening.filter((line) => ids.some((id) => line.includes(`pid=${id},`)));
  assert.deepEqual(own, []);
  await counter.close();

  await counter.open();
  await counter.page.getByText('Who is at the counter?').waitFor();
  await counter.page.keyboard.type(managerPin);
  await counter.page.getByRole('heading', { level: 1, name: 'Full menu' }).waitFor();
  await counter.close();
});

test('when an update of the tables fails, the packed app puts the backup back', async () => {
  const [checksum] = read('SELECT checksum FROM schema_migrations WHERE number = 11');
  // The last step runs a second time and fails, because its columns are already there.
  change('DELETE FROM schema_migrations WHERE number = 11');
  counter.start();
  const replaced = join(counter.dataFolder, 'replaced');
  await waitFor('the backup to be put back', () => existsSync(replaced) && readdirSync(replaced).length > 0);
  await new Promise((resolve) => setTimeout(resolve, 500));
  await counter.close();
  assert.equal(backupsEnding('-update.db').length, 1);
  assert.deepEqual(read('SELECT max(number) FROM schema_migrations'), [10]);
  assert.deepEqual(read('SELECT count(*) FROM orders'), [1]);

  change(
    "INSERT INTO schema_migrations VALUES (11, '0011_phone_pins', ?, '2026-01-01T00:00:00.000Z')",
    String(checksum),
  );
  await counter.open();
  await counter.page.getByText('Who is at the counter?').waitFor();
  await counter.close();
});
