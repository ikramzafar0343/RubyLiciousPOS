import assert from 'node:assert/strict';
import { afterAll, afterEach, beforeAll, test } from 'vitest';
import type { Shop } from '../support/shop.ts';
import { addFakeAndroid, type AndroidWindow, type FakeAndroid } from './fakeAndroid.ts';
import { PhoneWindow } from './phoneWindow.ts';
import { openPhoneShop } from './readyPhone.ts';

let shop: Shop;
const phone = new PhoneWindow();
const requests: string[] = [];
beforeAll(async () => {
  shop = await openPhoneShop();
  phone.beforeOpen = addFakeAndroid;
  await phone.open(shop.address);
  phone.browser.on('request', (request) => {
    if (request.url().includes('/api/')) requests.push(request.url());
  });
}, 60_000);
afterEach(() => {
  assert.deepEqual(phone.errors, []);
});
afterAll(async () => {
  await phone.dispose();
  await shop.close();
});

async function setChoice(choice: FakeAndroid['choice']): Promise<void> {
  await phone.page.evaluate((next) => {
    (window as unknown as AndroidWindow).fakeAndroid.choice = next;
  }, choice);
}
const papers = () => phone.page.evaluate(() => (window as unknown as AndroidWindow).fakeAndroid.papers);
const openThisPhone = () => phone.button(/Open this phone$/).tap();
const owner = '583021';

async function typeNewPin(label: string, pin: string): Promise<void> {
  await phone.page.getByLabel(label).fill(pin);
  await phone.page.getByLabel('The same PIN again').fill(pin);
}

test('the installed app starts without a server and makes its first manager', async () => {
  const { page } = phone;
  await page.getByText('Set up this phone').waitFor();
  await phone.picture('40-start-alone');
  assert.deepEqual(await phone.layoutFaults(), []);
  await phone.button('Start on this phone').tap();
  await page.getByText('Add the first manager').waitFor();
  await phone.picture('41-first-manager');
  assert.deepEqual(await phone.layoutFaults(), []);
  await page.getByLabel('Name').fill('Test owner');
  await typeNewPin('New PIN, 6 numbers', '123456');
  await phone.button('Save manager').tap();
  await page.getByText('This PIN is too easy to guess').waitFor();
  await typeNewPin('New PIN, 6 numbers', owner);
  await phone.button('Save manager').tap();
  await page.getByText('Who is selling?').waitFor();
  await phone.typePin(owner);
  await page.getByLabel('Cash in the drawer, Rs').fill('5000');
  await phone.button('Start shift').tap();
  await page.getByRole('heading', { level: 1, name: 'Full menu' }).waitFor();
});

test('a manager adds, changes and removes staff on the phone', async () => {
  const { page } = phone;
  await phone.openPart('Staff');
  await phone.button('Add staff').tap();
  await page.getByLabel('Name').fill('Test cashier');
  await typeNewPin('PIN, 4 numbers', '4826');
  await phone.picture('43-add-staff');
  assert.deepEqual(await phone.layoutFaults(), []);
  await phone.button('Save staff').tap();
  await phone.typePin(owner);
  await phone.said('Test cashier added');
  await phone.button('Edit Test cashier').tap();
  await phone.button('Remove').tap();
  await phone.button('Yes, remove').tap();
  await phone.typePin(owner);
  await phone.said('Test cashier removed');
  assert.equal(await phone.button('Edit Test cashier').count(), 0);
});

test('the printer of the Android app prints, and closing its list is no error', async () => {
  const { page } = phone;
  await openThisPhone();
  await page.getByText('Saved on this phone').waitFor();
  await phone.picture('42-this-phone-alone');
  await phone.button('Choose printer').tap();
  await setChoice('failed');
  await phone.button('Choose printer').tap();
  await page.getByText('Is Bluetooth on?').waitFor();
  await setChoice('done');
  await phone.button('Choose printer').tap();
  await phone.button('Print a test page').tap();
  await phone.said('Test page: Sent to printer');
  assert.ok(((await papers())[0] ?? 0) > 1_000);
  await page.goBack();
  await phone.openPart('Sale');
});

test('it sells, says where the sale is, and asks no server for anything', async () => {
  const { page } = phone;
  await phone.addDish('Zinger Burger', 'Single');
  await phone.button(/View order/).tap();
  await phone.button('Exact').tap();
  await phone.button('Take cash, Rs 400').tap();
  await page.getByText('Saved on this phone.', { exact: true }).waitFor();
  await phone.button('Print receipt').waitFor();
  await phone.button('Start next order').tap();
  await phone.button('This phone. Open this phone').waitFor();
  await page.reload();
  await page.getByText('Who is selling?').waitFor();
  await phone.typePin(owner);
  await phone.button(/^Orders/).tap();
  await phone.ticket('-001').waitFor();
  assert.equal(await page.getByText('Waiting to sync').count(), 0);
  assert.deepEqual(requests, []);
  assert.equal(await page.evaluate(() => navigator.serviceWorker.getRegistration().then((one) => one ?? null)), null);
});
