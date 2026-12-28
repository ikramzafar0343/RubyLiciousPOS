import assert from 'node:assert/strict';
import { afterAll, afterEach, beforeAll, test } from 'vitest';
import { roomyLimits, Shop } from '../support/shop.ts';
import { CounterWindow } from './counterWindow.ts';
import { managerPin, setupCodeFor } from './readyCounter.ts';

let shop: Shop;
const counter = new CounterWindow();
beforeAll(async () => {
  await counter.open();
});
afterEach(() => {
  assert.deepEqual(counter.errors, []);
});
afterAll(async () => {
  await counter.dispose();
  await shop.close();
});

test('a new PC starts and sells without any server', async () => {
  const { page } = counter;
  await counter.button('Start on this PC').waitFor();
  await counter.picture('40-start-alone');
  await counter.button('Start on this PC').click();
  await page.getByLabel('Name').fill('Test owner');
  await page.getByLabel('New PIN, 6 numbers').fill(managerPin);
  await page.getByLabel('The same PIN again').fill(managerPin);
  await counter.button('Save manager').click();
  await page.getByText('Who is at the counter?').waitFor();
  await page.keyboard.type(managerPin);
  await page.getByLabel('Cash in the drawer, Rs').fill('5000');
  await counter.button('Start shift').click();
  await page.getByRole('heading', { level: 1, name: 'Full menu' }).waitFor();
  await counter.addDish('Zinger Burger', 'Single');
  await counter.button('Exact').click();
  await counter.button('Take cash, Rs 400').click();
  await page.getByText('Saved on this PC.', { exact: true }).waitFor();
  await counter.picture('41-sold-alone');
  await counter.button('Start next order').click();
  await counter.button(/On this PC/).click();
  await page.getByText('Not needed, no cloud yet').waitFor();
  await page.keyboard.press('Escape');
});

test('staff are added without internet', async () => {
  const { page } = counter;
  await counter.goTo('Settings');
  await counter.button('Add staff').click();
  await page.getByLabel('Name', { exact: true }).fill('Test cashier');
  await page.getByLabel('PIN, 4 numbers').fill('4826');
  await page.getByLabel('The same PIN again').fill('4826');
  await counter.button('Save staff').click();
  await page.getByText('Manager PIN needed').waitFor();
  await page.keyboard.type(managerPin);
  await counter.said('Test cashier added');
});

test('a cloud is connected later and gets the order and the staff', async () => {
  const { page } = counter;
  shop = await Shop.open(roomyLimits);
  await shop.cloud.rows('DELETE FROM staff');
  await counter.button('Printer and sync').click();
  await page.getByRole('heading', { name: 'Connect a cloud' }).waitFor();
  await counter.picture('42-connect-cloud');
  await page.getByLabel('Cloud address').fill(shop.address);
  await page.getByLabel('Setup code').fill(await setupCodeFor(shop));
  await counter.button('Connect').click();
  await counter.said('Connected. Your orders are being sent now');
  await counter.button(/^Online/).waitFor();
  await page.getByRole('heading', { name: 'Connect a cloud' }).waitFor({ state: 'detached' });
  await page.getByText('0 changes waiting to sync').waitFor();
  assert.equal(await shop.cloud.count('orders'), 1);
  assert.equal(await shop.cloud.count('staff'), 2);
});
