import assert from 'node:assert/strict';
import { afterAll, afterEach, beforeAll, test } from 'vitest';
import { roomyLimits, Shop } from '../support/shop.ts';
import { CounterWindow } from './counterWindow.ts';
import { managerPin, setupCodeFor } from './readyCounter.ts';

let shop: Shop;
const counter = new CounterWindow();
beforeAll(async () => {
  shop = await Shop.open(roomyLimits);
  await shop.cloud.rows('DELETE FROM staff');
  await counter.open();
});
afterEach(() => {
  assert.deepEqual(counter.errors, []);
});
afterAll(async () => {
  await counter.dispose();
  await shop.close();
});

test('a new PC is set up, gets its first manager and starts a shift', async () => {
  const { page } = counter;
  const code = await setupCodeFor(shop);
  await counter.picture('01-setup');
  await counter.button('I have a cloud address and a code').click();
  await page.getByLabel('Cloud address').fill(shop.address);
  await page.getByLabel('Setup code').fill(code);
  await counter.button('Connect this PC').click();
  await page.getByLabel('Name').fill('Test owner');
  await page.getByLabel('New PIN, 6 numbers').fill(managerPin);
  await page.getByLabel('The same PIN again').fill(managerPin);
  await counter.picture('02-first-manager');
  await counter.button('Save manager').click();
  await page.getByText('Who is at the counter?').waitFor();
  await counter.picture('03-lock');
  await page.keyboard.type(managerPin);
  await page.getByLabel('Cash in the drawer, Rs').fill('5000');
  await counter.picture('04-start-shift');
  await counter.button('Start shift').click();
  await page.getByRole('heading', { level: 1, name: 'Full menu' }).waitFor();
  await counter.picture('05-sale-empty');
});

test('orders are sold with the keyboard, sent to the kitchen and put on hold', async () => {
  const { page } = counter;
  await counter.addDish('Zinger Burger', 'Single');
  await counter.addDish('Zinger Burger', 'Single');
  await page.keyboard.press('F2');
  await page.keyboard.type('plain fries');
  await counter.addDish('Plain Fries', 'Large');
  await counter.picture('07-cart');
  await page.keyboard.press('F4');
  await page.keyboard.type('5000');
  await page.keyboard.press('Enter');
  await page.getByRole('heading', { name: 'D1-001' }).waitFor();
  await page.getByText('Rs 3,900').first().waitFor();
  await counter.picture('08-paid');

  await page.getByLabel('Search menu').fill('');
  await counter.addDish('Chicken Grill Burger', 'Meal');
  await counter.button('Dine in').click();
  await page.getByLabel('Table number').fill('4');
  await counter.button('Kitchen, pay later').click();
  await counter.said('D1-002');

  await counter.addDish('Zinger Cheese Burger', 'Single');
  await counter.button('Delivery').click();
  await counter.button('Hold').click();
  await page
    .getByRole('alert')
    .filter({ hasText: /address/i })
    .waitFor();
  await page.getByLabel('Customer phone').fill('0300 1234567');
  await page.getByLabel('Delivery address').fill('House 12, Street 5, G-9/1, Islamabad');
  await counter.button('Hold').click();
  await counter.said('D1-003');
  await page
    .getByRole('link', { name: /Orders/ })
    .filter({ hasText: '3' })
    .waitFor();
});

test('an order moves over the board, is edited, undone, cancelled and deleted', async () => {
  const { page } = counter;
  await counter.goTo('Orders');
  await counter.column('In kitchen').getByText('D1-001').waitFor();
  await counter.picture('10-orders-board');

  // A paid order goes to ready and is handed over.
  await counter.ticket('D1-001').getByRole('button', { name: 'Mark ready' }).click();
  await counter.column('Ready').getByText('D1-001').waitFor();
  await counter.ticket('D1-001').getByRole('button', { name: 'Hand over' }).click();
  await counter.column('Completed').getByText('D1-001').waitFor();

  // An unpaid order gets one more item, and the change is undone.
  await counter.button('Edit D1-002').click();
  await page.getByLabel('Add an item').fill('karak');
  await counter.picture('11-edit-add');
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /^Karak Tea/ })
    .first()
    .click();
  await counter.picture('12-edit');
  await counter.button('Save changes').click();
  await counter.said('D1-002 updated');
  await counter
    .ticket('D1-002')
    .getByText(/Karak Tea/)
    .waitFor();
  await counter.picture('13-undo');
  await counter.button('Undo').click();
  await counter.said('D1-002 is as it was');
  assert.equal(
    await counter
      .ticket('D1-002')
      .getByText(/Karak Tea/)
      .count(),
    0,
  );

  // Its cash is taken on the Sale screen.
  await counter.ticket('D1-002').getByRole('button', { name: 'Take cash' }).click();
  await page.getByRole('heading', { name: 'D1-002' }).waitFor();
  await counter.picture('14-take-cash');
  await counter.button('Exact').click();
  await counter.button(/^Take cash, Rs 550/).click();
  await page.getByText('Take cash').waitFor({ state: 'detached' });
  await counter.goTo('Orders');
  await counter.ticket('D1-002').getByText('Paid').waitFor();

  // Making a paid order smaller gives money back and needs a reason.
  await counter.button('Edit D1-002').click();
  await page.getByLabel('Add an item').fill('zinger burger, single');
  await page.getByLabel('Add an item').fill('zinger burger');
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /^Zinger Burger, Single/ })
    .click();
  await page.getByText('Collect Rs 400 from the customer.').or(page.getByText('Write the reason.')).waitFor();
  await page.getByLabel('Reason for this change').fill('Wrong dish');
  await page.getByText('Collect Rs 400 from the customer.').waitFor();
  await counter.button('Remove Chicken Grill Burger').click();
  await page.getByText('Give Rs 150 back to the customer.').waitFor();
  await counter.picture('15-refund');
  await counter.button('Save changes').click();
  await counter.said('D1-002 updated');
  await counter.ticket('D1-002').getByText('Rs 400').waitFor();

  await counter.ticket('D1-003').getByRole('button', { name: 'Cancel order' }).click();
  await page.getByLabel('Reason').fill('Customer left');
  await counter.picture('16-cancel');
  await counter.button('Yes, cancel').click();
  await counter.said('D1-003 cancelled');
  await counter.column('Completed').getByText('D1-003').waitFor();

  await counter.button('Receipt for D1-001').click();
  await page.getByRole('region', { name: 'Kitchen ticket' }).waitFor();
  await counter.picture('17-papers');
  await counter.button('Close').click();

  await page.getByLabel('Find an order').fill('islamabad');
  await page.getByText('No order matches.').waitFor();
  await page.getByLabel('Find an order').fill('0300');
  await page.getByRole('row', { name: /D1-003/ }).waitFor();
  await page.getByLabel('Find an order').fill('');
  await page.getByRole('row', { name: /D1-001/ }).waitFor();
  await counter.picture('18-orders-list');
  await counter.button('Delete D1-003').click();
  await page.getByLabel('Reason').fill('Test order');
  await counter.button('Yes, delete').click();
  await counter.said('D1-003 deleted');
  await page.getByRole('row', { name: /D1-003/ }).waitFor({ state: 'detached' });
});
