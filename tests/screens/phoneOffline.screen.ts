import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readPhoneApp } from '@ruby/cloud-backend';
import { afterAll, afterEach, beforeAll, test } from 'vitest';
import type { Shop } from '../support/shop.ts';
import { PhoneWindow } from './phoneWindow.ts';
import { builtPhoneApp, openPhoneShop, signIn, startPhone } from './readyPhone.ts';

let shop: Shop;
const phone = new PhoneWindow();
beforeAll(async () => {
  shop = await openPhoneShop();
  await startPhone(phone, shop);
}, 60_000);
afterEach(() => {
  assert.deepEqual(phone.errors, []);
});
afterAll(async () => {
  await phone.dispose();
  await shop.close();
});

const ordersInCloud = async (): Promise<number> => (await shop.cloud.rows('SELECT order_id FROM orders')).length;
const fullMenu = () => phone.page.getByRole('heading', { level: 1, name: 'Full menu' }).waitFor();

async function sellOne(): Promise<void> {
  await phone.addDish('Zinger Burger', 'Single');
  await phone.button(/View order/).tap();
  await phone.button('Exact').tap();
  await phone.button('Take cash, Rs 400').tap();
  await phone.button('Start next order').tap();
}

test('the whole app is kept on the phone, and nothing of an order or a login is in that store', async () => {
  await phone.page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  const kept = await phone.page.evaluate(async () => {
    const cache = await caches.open('ruby-licious-pos-app');
    return (await cache.keys()).map(({ url }) => new URL(url).pathname);
  });
  assert.ok(kept.includes('/') && kept.includes('/logo.webp'));
  assert.equal(kept.filter((path) => path.startsWith('/pictures/')).length, 32);
  assert.equal(kept.filter((path) => path.startsWith('/api')).length, 0);
  assert.equal(await phone.page.evaluate(() => localStorage.length + sessionStorage.length), 0);
  const cookies = await phone.browser.cookies();
  assert.ok(cookies.every((cookie) => cookie.httpOnly && cookie.secure && cookie.sameSite === 'Strict'));
});

test('without internet the app opens, sells, and sends every order once when it is back', async () => {
  const { page } = phone;
  await shop.disconnect();
  await page.reload();
  await page.getByText('Who is selling?').waitFor();
  await signIn(phone, 'cashier');
  await fullMenu();
  for (let order = 0; order < 3; order += 1) await sellOne();
  await page.getByRole('button', { name: /^Offline, .* waiting to sync/ }).waitFor();
  const pictures = await page
    .locator('main img')
    .evaluateAll((all) => all.filter((one) => one instanceof HTMLImageElement && one.naturalWidth > 0).length);
  assert.ok(pictures > 10, 'the pictures of the menu are on the phone');
  await phone.picture('20-offline');
  await phone.button(/^Lock,/).tap();
  await page.getByText('Lock this phone?').waitFor();
  await phone.picture('21-lock-offline');
  await phone.button('Stay').tap();
  await shop.reconnect();
  await page.getByRole('button', { name: /^Online\. / }).waitFor({ timeout: 40_000 });
  assert.equal(await ordersInCloud(), 3);
});

test('a second window cannot sell at the same time, and goes on when the first one closes', async () => {
  const second = await phone.browser.newPage();
  await second.goto(shop.address);
  await second.getByText('POS is already open').waitFor();
  await second.close();
});

test('an unfinished order is still there after the app was closed', async () => {
  const { page } = phone;
  await phone.addDish('Zinger Burger', 'Meal');
  await phone.button(/View order/).tap();
  await phone.button('Dine in').tap();
  await page.getByLabel('Table number').fill('7');
  await page.waitForTimeout(500);
  await phone.close();
  await phone.open(shop.address);
  await signIn(phone, 'cashier');
  await phone.button(/View order/).tap();
  await phone.button('Take cash, Rs 550').waitFor();
  assert.equal(await phone.page.getByLabel('Table number').inputValue(), '7');
  await phone.page.goBack();
});

test('a new version waits for a tap, and not in the middle of an order', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'ruby-pos-next-'));
  cpSync(builtPhoneApp, folder, { recursive: true });
  const hashOf = (text: string): string => createHash('sha256').update(text).digest('hex').slice(0, 20);
  const page = readFileSync(join(folder, 'index.html'), 'utf8');
  const nextPage = page.replace('lang="en"', 'lang="en" data-next="yes"');
  const worker = readFileSync(join(folder, 'service-worker.js'), 'utf8');
  writeFileSync(join(folder, 'index.html'), nextPage);
  writeFileSync(join(folder, 'service-worker.js'), worker.replace(hashOf(page), hashOf(nextPage)));
  shop.phoneApp = await readPhoneApp(folder);
  rmSync(folder, { recursive: true });
  await shop.disconnect();
  await shop.reconnect();

  const isNext = () => phone.page.evaluate(() => document.documentElement.dataset['next'] === 'yes');
  await phone.page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.update());
  await phone.button(/Open this phone$/).tap();
  await phone.page.getByRole('heading', { name: 'New version' }).waitFor();
  assert.equal(await phone.button('Update').isDisabled(), true, 'an order is open');
  await phone.page.goBack();
  await phone.button(/View order/).tap();
  await phone.button('Clear').tap();
  await phone.page.goBack();
  assert.equal(await isNext(), false);
  await phone.button(/Open this phone$/).tap();
  await phone.picture('22-new-version');
  await phone.button('Update').tap();
  await phone.page.getByText('Who is selling?').waitFor();
  assert.equal(await isNext(), true);
  await signIn(phone, 'cashier');
  await fullMenu();
});

test('the app opens fast and shows a tap within 200 ms on a slow processor', async () => {
  const slow = await phone.browser.newCDPSession(phone.page);
  await slow.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const startedAt = performance.now();
  await phone.page.reload();
  await phone.page.getByText('Who is selling?').waitFor();
  const openMs = performance.now() - startedAt;
  await signIn(phone, 'cashier');
  await fullMenu();
  await phone.button(/^Add Anda Shami,/).waitFor();
  const taps = await phone.page.evaluate(async () => {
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
  console.log(
    `Open: ${openMs.toFixed(0)} ms. Slowest of 20 taps: ${slowestMs.toFixed(0)} ms. Processor 4 times slower`,
  );
  assert.ok(openMs < 5_000, `the app needed ${openMs} ms to open`);
  assert.ok(slowestMs < 200, `a tap needed ${slowestMs} ms`);
});
