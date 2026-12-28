import assert from 'node:assert/strict';
import { rupees } from '@ruby/business-rules';
import { testCashier } from '@ruby/desktop-backend/test-support';
import { saveProduct } from '@ruby/desktop-backend/test-support/actions';
import { findOrder, readMenu, type Staff } from '@ruby/desktop-database';
import { afterAll, afterEach, beforeAll, test } from 'vitest';
import { roomyLimits, Shop, type Counter } from '../support/shop.ts';
import { cash, change } from '../support/twoCounters.ts';
import { CounterWindow } from './counterWindow.ts';
import { startCounter } from './readyCounter.ts';

/** The app window is one counter. The other one is the same code without a window. */
let shop: Shop;
let other: Counter;
let owner: Staff;
const counter = new CounterWindow();
beforeAll(async () => {
  shop = await Shop.open(roomyLimits);
  await startCounter(counter, shop);
  await shop.cloud.addStaff(shop.restaurantId, testCashier.staffId);
  other = await shop.addCounter('D2');
  await syncOther();
  const [row] = other.rows("SELECT staff_id AS id FROM staff WHERE name = 'Test owner'");
  owner = { staffId: String(row?.['id']), name: 'Test owner', role: 'manager' };
  other.database
    .prepare('INSERT INTO shifts (shift_id, opened_by, opened_at, opening_paisa) VALUES (?, ?, ?, 0)')
    .run('01900000-0000-7000-8000-0000000000f1', testCashier.staffId, new Date().toISOString());
});
afterEach(() => {
  assert.deepEqual(counter.errors, []);
});
afterAll(async () => {
  await counter.dispose();
  await shop.close();
});

const syncOther = async (): Promise<void> => assert.deepEqual(await other.sync(shop.address), { kind: 'upToDate' });
const orderId = (): string => String(other.rows('SELECT order_id AS id FROM orders')[0]?.['id']);
const allSynced = () => counter.page.getByText(/\d waiting/).waitFor({ state: 'detached', timeout: 30_000 });

test('an order made here appears on the other counter, and its next steps come back', async () => {
  await counter.addDish('Zinger Burger', 'Single');
  await counter.button('Kitchen, pay later').click();
  await counter.said('sent to the kitchen');
  await allSynced();
  await syncOther();
  assert.equal(findOrder(other.database, orderId())?.orderNumber, 'D1-001');
  change(other, orderId(), { stage: 'ready', reason: null }, { staff: testCashier, manager: null });
  await syncOther();
  await counter.goTo('Orders');
  await counter.button('Take cash').waitFor({ timeout: 30_000 });
});

test('cash taken on both counters without internet is shown, and a manager gives it back', async () => {
  const { page } = counter;
  await shop.disconnect();
  change(other, orderId(), { payment: cash(400), reason: null }, { staff: testCashier, manager: null }, false);
  await counter.button('Take cash').click();
  await counter.button('Exact').click();
  await counter.button('Take cash, Rs 400').click();
  await page.getByRole('heading', { name: 'D1-001' }).waitFor();
  await counter.button('Start next order').click();
  await shop.reconnect();
  await syncOther();
  await page.getByRole('button', { name: /^Online/ }).waitFor({ timeout: 40_000 });
  await allSynced();
  await counter.goTo('Orders');
  await page.getByText('Needs review: more money was taken than the total').waitFor({ timeout: 40_000 });
  await counter.picture('50-needs-review');
  await counter.goTo('Settings');
  await counter.button('Needs review').click();
  await counter.button('Give back Rs 400').waitFor();
  await counter.picture('51-review-order');
  await counter.button('Give back Rs 400').click();
  await counter.said('given back');
  await page.getByText('Nothing needs a check.').waitFor();
  await allSynced();
  await syncOther();
  assert.equal(findOrder(other.database, orderId())?.keptPaisa, rupees(400));
  assert.equal(await shop.cloud.count('refunds'), 1);
});

test('a price changed on both counters shows both versions, and the manager chooses', async () => {
  const { page } = counter;
  const price = (): number | null | undefined =>
    readMenu(other.database).find((item) => item.name === 'Zinger Burger')?.prices[0];
  const zinger = readMenu(other.database).find((item) => item.name === 'Zinger Burger');
  assert.ok(zinger);
  await shop.disconnect();
  await page.getByRole('button', { name: /^Offline/ }).waitFor({ timeout: 40_000 });
  await counter.goTo('Products');
  const field = page.getByLabel('Price of Zinger Burger, Single');
  await field.fill('450');
  await field.press('Enter');
  await counter.said('Zinger Burger updated');
  saveProduct(other.database, { ...zinger, prices: [rupees(420), ...zinger.prices.slice(1)] }, owner, new Date());
  await shop.reconnect();
  await syncOther();
  await page.getByRole('button', { name: /^Online/ }).waitFor({ timeout: 40_000 });
  await allSynced();
  await counter.goTo('Settings');
  await counter.button('Needs review').click();
  await page.getByText(/Used now: Zinger Burger.*Rs 420/).waitFor({ timeout: 40_000 });
  await page.getByText(/Changed here.*Rs 450/).waitFor();
  await counter.picture('52-review-product');
  await counter.button('Use mine').click();
  await counter.said('updated');
  await allSynced();
  await syncOther();
  assert.equal(price(), rupees(450));
});
