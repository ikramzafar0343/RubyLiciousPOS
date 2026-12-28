import assert from 'node:assert/strict';
import { afterAll, afterEach, beforeAll, test } from 'vitest';
import { roomyLimits, Shop } from '../support/shop.ts';
import { CounterWindow } from './counterWindow.ts';
import { managerPin, startCounter } from './readyCounter.ts';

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

const ordersInCloud = async (): Promise<number> => (await shop.cloud.rows('SELECT order_id FROM orders')).length;

test('a cash sale needs only the keyboard', async () => {
  const { keyboard } = counter.page;
  await keyboard.press('F2');
  await keyboard.type('zinger burger');
  await keyboard.press('Enter');
  await counter.page.getByRole('group', { name: 'Size of Zinger Burger' }).waitFor();
  await keyboard.press('Enter');
  await counter.button('Take cash, Rs 400').waitFor();
  await keyboard.press('F4');
  await keyboard.type('500');
  await keyboard.press('Enter');
  await counter.page.getByRole('heading', { name: 'D1-001' }).waitFor();
  await keyboard.press('Enter');
  await counter.page.getByRole('heading', { name: 'New order' }).waitFor();
  await counter.page.getByText(/waiting/).waitFor({ state: 'detached', timeout: 20_000 });
});

test('Enter adds exactly the dish that was typed, also when the PC is slow', async () => {
  const { page } = counter;
  for (const name of ['Anda Shami', 'Karak Tea', 'Zinger Platter']) {
    await page.keyboard.press('F2');
    // Typed and entered before the screen can draw anything in between.
    await page.evaluate((typed) => {
      const field = document.querySelector<HTMLInputElement>('#menu-search');
      if (!field) throw new Error('No search field');
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(field, typed);
      field.dispatchEvent(new Event('input', { bubbles: true }));
      field.form?.requestSubmit();
    }, name);
    await page.getByRole('button', { name: `One more ${name}` }).waitFor();
  }
  await page.getByText(/^Total\s*3 items$/).waitFor();
  await counter.button('Clear').click();
  await page.getByLabel('Search menu').fill('');
});

test('selling goes on without internet, and every order reaches the cloud once', async () => {
  const { page } = counter;
  await shop.disconnect();
  for (let order = 0; order < 3; order += 1) {
    await counter.addDish('Zinger Burger', 'Single');
    await counter.button('Exact').click();
    await counter.button('Take cash, Rs 400').click();
    await counter.button('Start next order').click();
  }
  await page.getByRole('button', { name: /^Offline.*3 waiting/ }).click();
  await counter.picture('40-offline');
  await page.keyboard.press('Escape');
  await shop.reconnect();
  await page.getByRole('button', { name: /^Online/ }).waitFor({ timeout: 40_000 });
  await page.getByText(/waiting/).waitFor({ state: 'detached', timeout: 20_000 });
  assert.equal(await ordersInCloud(), 4);
});

test('an unfinished order is still there after the app closes', async () => {
  await counter.addDish('Zinger Burger', 'Meal');
  await counter.button('Dine in').click();
  await counter.page.getByLabel('Table number').fill('7');
  await counter.page.waitForTimeout(500);
  await counter.restart();
  await counter.page.getByText('Who is at the counter?').waitFor();
  await counter.page.keyboard.type(managerPin);
  await counter.button('Take cash, Rs 550').waitFor();
  assert.equal(await counter.page.getByLabel('Table number').inputValue(), '7');
  await counter.button('Clear').click();
});

test('the app opens within 5 seconds and shows a tap within 100 ms', async () => {
  const startedAt = performance.now();
  await counter.restart();
  await counter.page.getByText('Who is at the counter?').waitFor();
  const openMs = performance.now() - startedAt;
  await counter.page.keyboard.type(managerPin);
  await counter.button(/^Add Anda Shami,/).waitFor();
  const taps = await counter.page.evaluate(async () => {
    const card = document.querySelector<HTMLButtonElement>('button[aria-label^="Add Anda Shami,"]');
    const nextPicture = (): Promise<void> =>
      new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));
    const times: number[] = [];
    for (let tap = 0; tap < 20; tap += 1) {
      const tappedAt = performance.now();
      card?.click();
      await nextPicture();
      times.push(performance.now() - tappedAt);
    }
    return times;
  });
  const slowestMs = Math.max(...taps);
  console.log(`Open and ready: ${openMs.toFixed(0)} ms. Slowest of 20 taps: ${slowestMs.toFixed(0)} ms`);
  await counter.page.getByText(/^Total\s*20 items$/).waitFor();
  assert.ok(openMs < 5_000, `the app needed ${openMs} ms to open`);
  assert.ok(slowestMs < 100, `a tap needed ${slowestMs} ms`);
  await counter.button('Clear').click();
});

test('thirty lines on the smallest screen still fit, without sideways scrolling', async () => {
  const { page } = counter;
  await counter.resize({ width: 1366, height: 768 });
  const cards = page.getByRole('button', { name: /^Add / });
  const names = await cards.evaluateAll((all) => all.slice(0, 30).map((card) => card.getAttribute('aria-label') ?? ''));
  for (const [index, name] of names.entries()) {
    await counter.button(name).click();
    const firstSize = page
      .getByRole('group', { name: /^Size of / })
      .getByRole('button')
      .filter({ hasText: /\d/ })
      .first();
    const added = page.getByText(new RegExp(`^Total\\s*${index + 1} items?$`));
    await firstSize.or(added).first().waitFor();
    if (await firstSize.isVisible()) await firstSize.click();
    await added.waitFor();
  }
  await counter.picture('41-small-long-order');
  await counter.button('Kitchen, pay later').click();
  await counter.said('sent to the kitchen');
  for (const screen of ['Orders', 'Products', 'Stock', 'Dashboard', 'Shift', 'Settings']) {
    await counter.goTo(screen);
    const extra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.equal(extra, 0, `${screen} scrolls sideways`);
    await counter.picture(`42-small-${screen.toLowerCase()}`);
  }
});
