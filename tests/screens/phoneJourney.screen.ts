import assert from 'node:assert/strict';
import { manager } from '@ruby/mobile-backend/test-support';
import { afterAll, afterEach, beforeAll, test } from 'vitest';
import type { Shop } from '../support/shop.ts';
import { PhoneWindow } from './phoneWindow.ts';
import { openPhoneShop, setUpPhone, signIn } from './readyPhone.ts';

let shop: Shop;
const phone = new PhoneWindow();
beforeAll(async () => {
  shop = await openPhoneShop();
  await phone.open(shop.address);
});
afterEach(() => {
  assert.deepEqual(phone.errors, []);
});
afterAll(async () => {
  await phone.dispose();
  await shop.close();
});

/** Checks the present screen in the usual and in the narrowest size, and takes its picture. */
async function check(name: string): Promise<void> {
  await phone.picture(name);
  assert.deepEqual(await phone.layoutFaults(), [], name);
  await phone.page.setViewportSize({ width: 360, height: 640 });
  assert.deepEqual(await phone.layoutFaults(), [], `${name}, narrow`);
  await phone.picture(`narrow/${name}`);
  await phone.page.setViewportSize({ width: 390, height: 844 });
}
async function expectClosedShift(): Promise<void> {
  for (let wait = 0; wait < 40; wait += 1) {
    const [row] = await shop.cloud.rows('SELECT 1 AS one FROM shifts WHERE closed_at IS NOT NULL');
    if (row) return;
    await phone.page.waitForTimeout(250);
  }
  assert.fail('the closed shift did not reach the cloud');
}
const heading = (name: string) => phone.page.getByRole('heading', { level: 1, name });

test('a new phone is set up, somebody signs in and starts a shift', async () => {
  const { page } = phone;
  await page.getByLabel('Setup code').waitFor();
  await check('01-setup');
  await setUpPhone(phone, shop);
  await check('02-lock');
  await phone.button('Test cashier').tap();
  await phone.typePin('0000');
  await page.getByText('Wrong PIN. Try again.').waitFor();
  await signIn(phone, 'cashier');
  await page.getByLabel('Cash in the drawer, Rs').fill('5000');
  await check('03-start-shift');
  await phone.button('Start shift').tap();
  await heading('Full menu').waitFor();
  await check('04-menu');
});

test('an order is sold for cash, one goes to the kitchen and one is put on hold', async () => {
  const { page } = phone;
  await phone.button(/^Add Zinger Burger,/).tap();
  await page.getByRole('group', { name: 'Size of Zinger Burger' }).waitFor();
  await check('05-sizes');
  await page
    .getByRole('group', { name: 'Size of Zinger Burger' })
    .getByRole('button', { name: /^Single/ })
    .tap();
  await page.getByLabel('Search menu').fill('fries');
  await heading('Search results').waitFor();
  await phone.addDish('Plain Fries', 'Large');
  await check('06-search');
  await phone.button(/View order/).tap();
  await page.getByRole('heading', { name: 'New order' }).waitFor();
  await phone.button('One more Zinger Burger').tap();
  await page.getByLabel(/^Cash received/).fill('5000');
  await check('07-order');
  await phone.button(/^Take cash, Rs/).tap();
  await heading('M1-001').waitFor();
  await page.getByText('Saved. Synced.').waitFor({ timeout: 20_000 });
  await check('08-paid');
  await phone.button('Start next order').tap();
  await page.getByLabel('Search menu').fill('');

  await phone.addDish('Chicken Grill Burger', 'Meal');
  await phone.button(/View order/).tap();
  await phone.button('Dine in').tap();
  await page.getByLabel('Table number').fill('4');
  await phone.button('Kitchen, pay later').tap();
  await phone.said('M1-002');
  await check('09-empty-order');
  await phone.button('Choose dishes').tap();

  await phone.addDish('Zinger Cheese Burger', 'Single');
  await phone.button(/View order/).tap();
  await phone.button('Delivery').tap();
  await phone.button('Hold').tap();
  await page
    .getByRole('alert')
    .filter({ hasText: /address/i })
    .waitFor();
  await page.getByLabel('Customer phone').fill('0300 1234567');
  await page.getByLabel('Delivery address').fill('House 12, Street 5, Islamabad');
  await phone.button('Hold').tap();
  await phone.said('M1-003');
  await page.goBack();
  await heading('Full menu').waitFor();
});

test('orders are moved, edited, undone, paid, cancelled and deleted', async () => {
  const { page } = phone;
  await page
    .getByRole('navigation')
    .getByRole('button', { name: /^Orders/ })
    .tap();
  await heading('Orders').waitFor();
  await phone.ticket('M1-003').waitFor();
  await check('10-orders');
  await phone.ticket('M1-001').getByRole('button', { name: 'Mark ready' }).tap();
  await phone.said('M1-001: Ready');
  await phone.ticket('M1-001').getByRole('button', { name: 'Hand over' }).tap();
  await phone.said('M1-001: Completed');

  await phone.button('Receipt for M1-001').tap();
  await page.getByRole('dialog').getByText('Paid', { exact: true }).waitFor();
  await check('11-receipt');
  await page.goBack();
  await page.getByRole('dialog').waitFor({ state: 'detached' });

  await phone.button('Edit M1-002').tap();
  await page.getByLabel('Add an item').fill('karak');
  await check('12-edit');
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /^Karak Tea/ })
    .first()
    .tap();
  await phone.button('Save changes').tap();
  await phone.said('M1-002 updated');
  await phone
    .ticket('M1-002')
    .getByText(/Karak Tea/)
    .waitFor();
  await phone.button('Undo').tap();
  await phone.said('M1-002 is as it was');
  assert.equal(
    await phone
      .ticket('M1-002')
      .getByText(/Karak Tea/)
      .count(),
    0,
  );

  await phone.ticket('M1-002').getByRole('button', { name: 'Take cash' }).tap();
  await heading('M1-002').waitFor();
  await phone.button('Exact').tap();
  await phone.button(/^Take cash, Rs/).tap();
  await phone.button('Start next order').tap();
  await page
    .getByRole('navigation')
    .getByRole('button', { name: /^Orders/ })
    .tap();

  // A cashier needs the PIN of a manager to delete an order.
  await phone.button('Delete M1-003').tap();
  await page.getByLabel('Reason').fill('Test order');
  await check('13-delete');
  await phone.button('Yes, delete').tap();
  await page.getByText('Manager PIN needed').waitFor();
  await check('14-manager-pin');
  await phone.typePin(manager.pin);
  await phone.said('M1-003 deleted');
  await phone.ticket('M1-003').waitFor({ state: 'detached' });
  await phone.button('On hold').tap();
  await page.getByText('No orders here.').waitFor();
});

test('the phone shows its internet, shift and printer, and the shift is closed', async () => {
  const { page } = phone;
  await phone.button(/^Online.*Open this phone/).tap({ timeout: 20_000 });
  await heading('This phone, M1').waitFor();
  await check('15-this-phone');
  await page.getByLabel('Amount in rupees').fill('500');
  await page.getByLabel('Reason').fill('Gas');
  await phone.button('Save').tap();
  await page.getByText('Manager PIN needed').waitFor();
  await phone.typePin(manager.pin);
  await page.getByText('Manager PIN needed').waitFor({ state: 'detached' });
  await page.getByText(/Gas/).first().waitFor();
  await page.getByLabel('Cash counted, Rs').scrollIntoViewIfNeeded();
  await check('16-shift');
  await page.getByLabel('Cash counted, Rs').fill('1');
  await page.getByText(/^Short by Rs/).waitFor();
  await phone.button('Close shift and lock').tap();
  await phone.button('Yes, close it').tap();
  await page.getByText('Who is selling?').waitFor();
  await page.getByText('No shift is open.').waitFor();
  await expectClosedShift();
});
