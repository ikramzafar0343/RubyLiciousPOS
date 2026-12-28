import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, test } from 'vitest';
import { roomyLimits, Shop } from '../support/shop.ts';
import { CounterWindow } from './counterWindow.ts';
import { managerPin, setupCodeFor, startCounter } from './readyCounter.ts';

let shop: Shop;
const counter = new CounterWindow();
const newPc = new CounterWindow();
const usb = mkdtempSync(join(tmpdir(), 'ruby-pos-usb-'));
beforeAll(async () => {
  shop = await Shop.open(roomyLimits);
  await startCounter(counter, shop);
});
afterEach(() => {
  assert.deepEqual(counter.errors, []);
  assert.deepEqual(newPc.errors, []);
});
afterAll(async () => {
  await counter.dispose();
  await newPc.dispose();
  await shop.close();
  rmSync(usb, { recursive: true });
});

const ordersInCloud = async (): Promise<number> => (await shop.cloud.rows('SELECT order_id FROM orders')).length;
const waitForOrders = async (wanted: number): Promise<void> => {
  for (let tries = 0; tries < 100 && (await ordersInCloud()) < wanted; tries += 1) {
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  assert.equal(await ordersInCloud(), wanted);
};
async function sell(window: CounterWindow): Promise<string> {
  await window.page.getByRole('link', { name: 'Sale' }).click();
  await window.addDish('Zinger Burger', 'Single');
  await window.button('Exact').click();
  await window.button('Take cash, Rs 400').click();
  const number = await window.page.getByRole('heading', { name: /^[A-Z][0-9]+-[0-9]+$/ }).innerText();
  await window.button('Start next order').click();
  return number;
}

test('a manager makes a backup with a second copy', async () => {
  const { page } = counter;
  await sell(counter);
  await counter.goTo('Settings');
  await counter.button('Printer and sync').click();
  await page.getByText('Choose a USB disk for a second copy.', { exact: false }).waitFor();
  await counter.picture('40-backups');
  await counter.chooseNext(usb);
  await counter.button('Choose a folder on another disk').click();
  await page.getByText(`Second copy in ${usb}`).waitFor();
  await page.getByText(/^Last checked backup/).waitFor();
  await counter.button('Back up now').waitFor();
  assert.ok(readdirSync(usb).some((name) => name.endsWith('-manual.db')));
});

test('damaged data is kept, a backup is put back, and the PC sells and syncs with a new number', async () => {
  const { page: before } = counter;
  await sell(counter);
  await waitForOrders(2);
  assert.equal(await before.getByText('damaged').count(), 0);
  await counter.close();
  const path = join(counter.dataFolder, 'pos.db');
  for (const ending of ['-wal', '-shm']) rmSync(path + ending, { force: true });
  writeFileSync(path, 'x'.repeat(50_000));

  await counter.open();
  const { page } = counter;
  await page.getByText('The saved orders cannot be read. Nothing was deleted.').waitFor();
  await counter.picture('41-damaged');
  await page.getByRole('group', { name: 'Backups' }).getByRole('button').first().click();
  await counter.button('Open this backup').click();
  await page.getByText(/counter D1, 1 order/).waitFor();
  await counter.picture('42-right-backup');
  await page.keyboard.type('111111');
  await page.getByText('Wrong PIN. Try again.').waitFor();
  await page.waitForTimeout(300);
  await page.keyboard.type(managerPin);

  await page.getByText('Who is at the counter?').waitFor();
  await page.keyboard.type(managerPin);
  await page.getByRole('heading', { level: 1, name: 'Full menu' }).waitFor();
  assert.doesNotMatch(await sell(counter), /^D1-/);
  // The order that was not in the backup comes back from the cloud, and the new one arrives.
  await waitForOrders(3);
  await counter.goTo('Orders');
  await page.getByText('D1-002').first().waitFor({ timeout: 20_000 });
  assert.equal(existsSync(join(counter.dataFolder, 'replaced')), true, 'the damaged file is still there');
});

test('a backup on a new PC sells at once and needs a setup code to sync', async () => {
  await counter.goTo('Settings');
  await counter.button('Printer and sync').click();
  await counter.button('Back up now').click();
  await counter.button('Back up now').waitFor();
  await counter.close();
  const backup = join(
    usb,
    readdirSync(usb)
      .filter((name) => name.endsWith('.db'))
      .sort()
      .at(-1) ?? '',
  );

  // The test computer keeps logins in plain text, so the old one is taken out, as Windows would on another PC.
  await shop.cloud.rows("UPDATE devices SET status = 'blocked' WHERE status = 'active'");
  await newPc.open();
  const { page } = newPc;
  await newPc.button('I have a backup of the old PC').click();
  await newPc.chooseNext(backup);
  await newPc.picture('43-new-pc');
  await newPc.button('Open this backup').click();
  await page.getByText('Is this the right backup?').waitFor();
  await page.keyboard.type(managerPin);
  await page.getByText('Who is at the counter?').waitFor();
  await page.keyboard.type(managerPin);
  await page.getByRole('heading', { level: 1, name: 'Full menu' }).waitFor();
  await sell(newPc);
  await newPc.goTo('Settings');
  await newPc.button('Printer and sync').click();
  await page.getByLabel('New setup code').fill(await setupCodeFor(shop));
  await newPc.picture('44-new-code');
  await newPc.button('Connect').click();
  await waitForOrders(4);
  await page.getByLabel('New setup code').waitFor({ state: 'detached' });
});
