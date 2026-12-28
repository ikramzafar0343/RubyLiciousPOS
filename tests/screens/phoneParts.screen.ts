import assert from 'node:assert/strict';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, test } from 'vitest';
import type { Shop } from '../support/shop.ts';
import { startAlone } from './fakeAndroid.ts';
import { PhoneWindow } from './phoneWindow.ts';
import { builtPhoneApp, openPhoneShop } from './readyPhone.ts';

const owner = '583021';
let shop: Shop;
const phone = new PhoneWindow();
beforeAll(async () => {
  shop = await openPhoneShop();
  await startAlone(phone, shop.address, owner);
}, 60_000);
afterEach(() => {
  assert.deepEqual(phone.errors, []);
});
afterAll(async () => {
  await phone.dispose();
  await shop.close();
});

const partNames = async (): Promise<string[]> => {
  const parts = phone.page.getByRole('navigation', { name: 'All parts' }).getByRole('button');
  return (await parts.allInnerTexts()).map((text) => text.split('\n')[0] ?? '');
};
async function sell(dish: string, size: string): Promise<void> {
  await phone.addDish(dish, size);
  await phone.button(/View order/).tap();
  await phone.button('Exact').tap();
  await phone.button(/^Take cash, Rs/).tap();
  await phone.button('Start next order').tap();
}

test('the side menu shows a manager every part, and back closes it', async () => {
  const { page } = phone;
  await phone.button('Open menu').tap();
  await phone.check('50-side-menu');
  assert.deepEqual(await partNames(), [
    'Sale',
    'Orders',
    'Dashboard',
    'Products',
    'Stock',
    'Shift',
    'Staff',
    'Activity',
    'Settings',
  ]);
  await page.goBack();
  await page.getByRole('dialog').waitFor({ state: 'detached' });
  await phone.openPart('Dashboard');
  await phone.openPart('Stock');
  await phone.openPart('Activity');
  await page.goBack();
  await page.getByRole('heading', { level: 1, name: 'Full menu' }).waitFor();
});

test('an empty dashboard says so, and after two sales it shows the true cash', async () => {
  const { page } = phone;
  await phone.openPart('Dashboard');
  await page.getByText('No cash taken in these 7 days yet.').waitFor();
  await phone.check('51-dashboard-empty');
  await phone.openPart('Sale');
  await sell('Zinger Burger', 'Single');
  await sell('Zinger Burger', 'Meal');
  await phone.addDish('Zinger Cheese Burger', 'Single');
  await phone.button(/View order/).tap();
  await phone.button('Kitchen, pay later').tap();
  await phone.button('Choose dishes').tap();
  await phone.openPart('Dashboard');
  const cash = page.getByRole('region', { name: 'Cash taken' });
  await cash.getByText('Rs 950').first().waitFor();
  await phone.check('52-dashboard');
  await phone.button('Today').tap();
  await cash.getByText('Cash taken today, by hour').waitFor();
  await phone.picture('53-dashboard-today');
  await cash.getByRole('slider', { name: 'Hour' }).fill('0');
  assert.match((await cash.getByRole('slider').getAttribute('aria-valuetext')) ?? '', /, Rs \d+$/);
  const now = page.getByRole('region', { name: 'Orders right now' });
  await now.getByText(/1 order still to pay/).waitFor();
  await now.scrollIntoViewIfNeeded();
  await phone.picture('54-dashboard-orders');
  await page.getByRole('region', { name: 'Stock to buy' }).scrollIntoViewIfNeeded();
  await phone.picture('55-dashboard-stock');
});

test('a price is changed in the list, and the sale uses it at once', async () => {
  const { page } = phone;
  await phone.openPart('Products');
  await phone.check('56-products');
  await page.getByLabel('Search products').fill('zinger burger');
  const price = page.getByLabel('Price of Zinger Burger, Single');
  await price.fill('450');
  await price.blur();
  await phone.said('Zinger Burger updated');
  await phone.openPart('Sale');
  await phone.addDish('Zinger Burger', 'Single');
  await phone.button(/View order/).tap();
  await phone.button('Take cash, Rs 450').waitFor();
  await phone.button('Clear').tap();
  await page.goBack();
});

test('a product with a photo is added, sold out, removed and brought back', async () => {
  const { page } = phone;
  await phone.openPart('Products');
  await phone.button('Add product').tap();
  await page.getByText('Give the product a name.').waitFor();
  await page.getByLabel('Name', { exact: true }).fill('Test Burger');
  await page.getByRole('dialog').getByLabel('Price', { exact: true }).fill('700');
  await page.locator('input[type=file]').setInputFiles(join(builtPhoneApp, 'icons/icon-192.png'));
  await page.getByRole('dialog').locator('img[src^="blob:"]').waitFor();
  await phone.check('57-add-product');
  await phone.button('Save product').tap();
  await phone.said('Test Burger added to the menu');
  await phone.openPart('Sale');
  await page.getByLabel('Search menu').fill('test burger');
  const photo = page.locator('main img[src^="blob:"]');
  await photo.waitFor();
  assert.ok(await photo.evaluate((one) => (one as HTMLImageElement).naturalWidth > 0));
  await phone.openPart('Products');
  await page.getByLabel('Search products').fill('test burger');
  await page.getByRole('switch', { name: 'Test Burger is on sale' }).tap();
  await page.getByRole('switch', { name: 'Test Burger is on sale', checked: false }).waitFor();
  await phone.button('Edit Test Burger').tap();
  await phone.button('Delete').tap();
  await phone.said('Test Burger removed from the menu');
  await page.getByRole('main').getByText('Nothing on the menu matches').waitFor();
  await phone.button('Undo').tap();
  await phone.said('Test Burger is as it was');
  await phone.button('Edit Test Burger').waitFor();
});

test('stock is added, counted down and corrected', async () => {
  const { page } = phone;
  await phone.openPart('Stock');
  await page.getByText('No stock items yet.', { exact: false }).waitFor();
  await phone.button('Add item').tap();
  await page.getByLabel('Name').fill('Mozzarella cheese');
  await page.getByLabel('Counted in').fill('kg');
  await page.getByLabel('Amount now').fill('3');
  await page.getByLabel('Warn me below').fill('2.5');
  await phone.check('58-add-stock');
  await phone.button('Save item').tap();
  await phone.said('Mozzarella cheese added to stock');
  await phone.button('Take 1 kg of Mozzarella cheese out').tap();
  await phone.said('Mozzarella cheese, now 2 kg');
  await page.getByText('Low', { exact: true }).waitFor();
  await phone.check('59-stock');
  await phone.button('Undo').tap();
  await phone.said('Mozzarella cheese is as it was');
  await page.getByText('Enough', { exact: true }).waitFor();
});

test('the receipt words change, and the receipt of an order shows them', async () => {
  const { page } = phone;
  await phone.openPart('Settings');
  await page.getByLabel('Address').fill('Test street 5');
  await phone.check('60-settings');
  await phone.button('Save receipt').tap();
  await phone.said('Receipt updated');
  await phone.button('Printer and sync').tap();
  await phone.check('61-settings-printer');
  await phone.openPart('Orders');
  await phone
    .button(/^Receipt for /)
    .first()
    .tap();
  await page.getByRole('dialog').getByText('Test street 5').waitFor();
  await page.goBack();
});

test('shift, staff and activity open, and activity names what was done', async () => {
  const { page } = phone;
  await phone.openPart('Shift');
  await page.getByText('Should be with this phone').waitFor();
  await phone.check('62-shift');
  await phone.openPart('Staff');
  await phone.check('63-staff');
  await phone.button('Add staff').tap();
  await page.getByLabel('Name').fill('Test cashier');
  await page.getByLabel('PIN, 4 numbers').fill('4826');
  await page.getByLabel('The same PIN again').fill('4826');
  await phone.button('Save staff').tap();
  await phone.typePin(owner);
  await phone.said('Test cashier added');
  await phone.openPart('Activity');
  await page.getByText(/^Added stock item: Mozzarella cheese/).waitFor();
  await phone.check('64-activity');
  await page.getByText(/^Started the shift with: Rs 5,000/).waitFor();
});

test('a cashier sees only the parts of a cashier, also behind a saved address', async () => {
  const { page } = phone;
  await phone.openPart('Dashboard');
  await phone.button('Open menu').tap();
  await phone.button('Lock this phone').tap();
  await page.getByText('Who is selling?').waitFor();
  await phone.button('Test cashier').tap();
  await phone.typePin('4826');
  await page.getByRole('heading', { level: 1, name: 'Full menu' }).waitFor();
  await phone.button('Open menu').tap();
  await phone.check('65-side-menu-cashier');
  assert.deepEqual(await partNames(), ['Sale', 'Orders', 'Stock', 'Shift']);
  await page.goBack();
  await page.evaluate(() => window.history.pushState({}, '', '/?view=dashboard'));
  await page.waitForTimeout(500);
  assert.equal(await page.getByRole('heading', { level: 1, name: 'Dashboard' }).count(), 0);
  assert.equal(new URL(page.url()).search, '');
  await phone.openPart('Stock');
  await phone.button('Add 1 kg of Mozzarella cheese').tap();
  await page.getByText('Manager PIN needed').waitFor();
  await phone.typePin(owner);
  await phone.said('Mozzarella cheese, now 4 kg');
});
