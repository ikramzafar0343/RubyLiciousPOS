import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, test } from 'vitest';
import { roomyLimits, Shop } from '../support/shop.ts';
import { CounterWindow } from './counterWindow.ts';
import { managerPin, startCounter } from './readyCounter.ts';

const photo = fileURLToPath(new URL('../../desktop-app/frontend/public/logo.webp', import.meta.url));
const cashierPin = '4826';
let shop: Shop;
const counter = new CounterWindow();
beforeAll(async () => {
  shop = await Shop.open(roomyLimits);
  await startCounter(counter, shop);
});
afterEach(() => {
  assert.deepEqual(counter.errors, []);
});
afterAll(async () => {
  await counter.dispose();
  await shop.close();
});

test('products get a new price, a photo and an undo', async () => {
  const { page } = counter;
  await counter.goTo('Products');
  await counter.picture('20-products');
  const price = page.getByLabel('Price of Zinger Burger, Single');
  await price.fill('420');
  await price.press('Enter');
  await counter.said('Zinger Burger updated');
  await counter.button('Undo').click();
  await counter.said('Zinger Burger is as it was');
  assert.equal(await price.inputValue(), '400');

  await counter.button('Add product').click();
  await page.getByText('Give the product a name.').waitFor();
  await page.locator('input[type=file]').setInputFiles(photo);
  await page.getByLabel('Name', { exact: true }).fill('Family Feast With A Very Long Name For The Menu');
  await counter.button('Medium and large').click();
  await page.getByLabel('Medium', { exact: true }).fill('900');
  await page.getByLabel('Large', { exact: true }).fill('1500');
  await counter.picture('21-add-product');
  await counter.button('Save product').click();
  await counter.said('added to the menu');
  await page.getByRole('link', { name: 'Sale' }).click();
  await page.getByLabel('Search menu').fill('family feast');
  await counter.picture('22-new-product-on-sale');
  await counter.addDish('Family Feast With A Very Long Name For The Menu', 'Large');
  await page.getByText('Rs 1,500').first().waitFor();
  await counter.button('Clear').click();

  await counter.goTo('Products');
  await page.getByLabel('Search menu').fill('family feast');
  await counter.button(/^Delete Family Feast/).click();
  await counter.said('removed from the menu');
  await counter.button('Undo').click();
  await counter.button(/^Delete Family Feast/).waitFor();
  await page.getByRole('switch', { name: /^Family Feast/ }).click();
  await page.getByText('Sold out', { exact: true }).waitFor();
});

test('stock starts empty, is counted and can be undone', async () => {
  const { page } = counter;
  await counter.goTo('Stock');
  await page.getByText('No stock items yet.', { exact: false }).waitFor();
  await counter.picture('23-stock-empty');
  for (const [name, unit, amount, reorder] of [
    ['Mozzarella cheese', 'kg', '1.5', '4'],
    ['Burger buns', 'pcs', '120', '60'],
    ['Chicken fillet', 'kg', '0', '5'],
  ] as const) {
    await counter.button('Add item').click();
    await page.getByLabel('Name', { exact: true }).fill(name);
    await page.getByLabel('Counted in').fill(unit);
    await page.getByLabel('Amount now').fill(amount);
    await page.getByLabel('Warn me below').fill(reorder);
    await counter.button('Save item').click();
    await counter.said(`${name} added to stock`);
  }
  await counter.button('Add 1 kg of Mozzarella cheese').click();
  await counter.said('Mozzarella cheese, now 2.5 kg');
  await counter.picture('24-stock');
  await counter.button('Undo').click();
  await counter.said('Mozzarella cheese is as it was');
  await counter.button('Out of stock').click();
  await page.getByRole('heading', { name: 'Chicken fillet' }).waitFor();
  assert.equal(await page.getByRole('heading', { name: 'Burger buns' }).count(), 0);
});

test('the dashboard shows the real cash and orders', async () => {
  const { page } = counter;
  await page.getByRole('link', { name: 'Dashboard' }).click();
  await counter.picture('25-dashboard-empty');
  await page.getByRole('link', { name: 'Sale' }).click();
  await counter.addDish('Zinger Burger', 'Single');
  await counter.button('Exact').click();
  await counter.button('Take cash, Rs 400').click();
  await counter.button('Start next order').click();
  await counter.addDish('Zinger Burger', 'Meal');
  await counter.button('Kitchen, pay later').click();
  await counter.goTo('Dashboard');
  await page.getByRole('region', { name: 'Cash taken' }).getByText('Rs 400').first().waitFor();
  await page.getByText('Rs 550, 1 order still to pay').waitFor();
  await counter.picture('26-dashboard');
  await page.getByRole('group', { name: 'Period' }).getByRole('button').first().click();
  await page.getByText('Cash taken today, by hour').waitFor();
  await counter.picture('27-dashboard-today');
});

test('settings: a new cashier, the receipt words and the record of who did what', async () => {
  const { page } = counter;
  await counter.goTo('Settings');
  await counter.button('Add staff').click();
  await page.getByLabel('Name', { exact: true }).fill('Test cashier');
  await page.getByLabel('PIN, 4 numbers').fill(cashierPin);
  await page.getByLabel('The same PIN again').fill(cashierPin);
  await counter.picture('28-add-staff');
  await counter.button('Save staff').click();
  await page.getByText('Manager PIN needed').waitFor();
  await counter.picture('29-manager-pin');
  await page.keyboard.type('111111');
  await page.getByText('That is not the right manager PIN.').waitFor();
  await page.waitForTimeout(1_200);
  await page.keyboard.type(managerPin);
  await counter.said('Test cashier added');
  await counter.picture('30-staff');

  await counter.button('Receipt').click();
  await page.getByLabel('Message at the bottom').fill('Thank you, come again');
  await counter.picture('31-receipt');
  await counter.button('Save receipt').click();
  await counter.said('Receipt updated');
  await counter.button('Printer and sync').click();
  await page.getByText('Not connected yet').first().waitFor();
  await counter.picture('32-printer');
  await counter.button('Activity').click();
  await page.getByText(/Changed the receipt/).waitFor();
  await counter.picture('33-activity');
});

test('a cashier sees no manager screens and needs a manager to take cash out', async () => {
  const { page } = counter;
  await counter.button(/Lock/).click();
  await counter.signIn('Test cashier', cashierPin);
  await page.getByRole('heading', { level: 1, name: 'Full menu' }).waitFor();
  const names = await page.getByRole('navigation').getByRole('link').allInnerTexts();
  assert.deepEqual(
    names.map((name) => name.replaceAll(/[^A-Za-z]/g, '')),
    ['Sale', 'Orders', 'Stock', 'Shift'],
  );
  await counter.goTo('Shift');
  await page.getByLabel('Amount in rupees').fill('700');
  await page.getByLabel('Reason').fill('Gas cylinder');
  await counter.picture('34-shift');
  await counter.button('Save').click();
  await page.getByText('Take out Rs 700, Gas cylinder').waitFor();
  await page.keyboard.type(managerPin);
  await counter.said('Took out Rs 700, Gas cylinder');
  await page.getByRole('region', { name: 'Should be in the drawer' }).getByText('Rs 4,700').waitFor();
});

test('closing the shift shows a short drawer, asks once and logs out', async () => {
  const { page } = counter;
  await page.getByLabel('Cash counted, Rs').fill('4600');
  await page.getByText('Short by Rs 100.').waitFor();
  await counter.button('Close shift and log out').click();
  await counter.picture('35-close-shift');
  await counter.button('Yes, close it').click();
  await page.getByText('No shift is open.').waitFor();
});
