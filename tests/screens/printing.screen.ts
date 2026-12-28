import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, test } from 'vitest';
import { FakePrinter } from '@ruby/desktop-backend/test-support/printer';
import { roomyLimits, Shop } from '../support/shop.ts';
import { CounterWindow } from './counterWindow.ts';
import { startCounter } from './readyCounter.ts';

const pictureFolder = process.env['SCREEN_PICTURES'];
const urduName = 'چکن کڑاہی';
let shop: Shop;
let printer: FakePrinter;
const counter = new CounterWindow();
beforeAll(async () => {
  [shop, printer] = await Promise.all([Shop.open(roomyLimits), FakePrinter.start()]);
  await startCounter(counter, shop);
});
afterEach(() => {
  assert.deepEqual(counter.errors, []);
});
afterAll(async () => {
  keepBytes();
  await counter.dispose();
  await printer.stop();
  await shop.close();
});

/** Keeps what came out of the printer, so a person can draw it and look at it. */
function keepBytes(): void {
  if (pictureFolder === undefined) return;
  mkdirSync(pictureFolder, { recursive: true });
  printer.jobs.forEach((bytes, index) => writeFileSync(join(pictureFolder, `paper-${index}.bin`), bytes));
}

const drawerPulse = Buffer.of(0x1b, 0x70);

/** Waits until the printer has this many jobs, then gives their words. */
async function papers(count: number): Promise<string[]> {
  for (let tries = 0; printer.jobs.length < count && tries < 80; tries += 1) await counter.page.waitForTimeout(100);
  await counter.page.waitForTimeout(300);
  assert.equal(printer.jobs.length, count);
  return printer.jobs.map((_, index) => printer.words(index));
}

async function sell(dish: string, size: string): Promise<void> {
  await counter.addDish(dish, size);
  await counter.button('Exact').click();
  await counter.button(/^Take cash/).click();
  await counter.button('Start next order').waitFor();
}

test('before a printer is set up, the app says that nothing prints', async () => {
  const { page } = counter;
  await sell('Zinger Burger', 'Single');
  await page.getByText('No printer is set up, so no receipt is printed.').waitFor();
  await counter.button('Start next order').click();
  assert.equal(printer.jobs.length, 0);
});

test('a manager sets up a network printer and prints a test page', async () => {
  const { page } = counter;
  await counter.goTo('Settings');
  await counter.button('Receipt').click();
  await page.getByLabel('Address', { exact: true }).fill('Shop 5, Main Market');
  await counter.button('Save receipt').click();
  await counter.said('Receipt updated');
  await counter.button('Printer and sync').click();
  await page.getByText('No printer found.', { exact: false }).waitFor();
  assert.equal(await counter.button('Print a test page').isEnabled(), false);
  await counter.button('Network (LAN)').click();
  await page.getByLabel('Address of the printer').fill('8.8.8.8');
  await counter.button('Save address').click();
  await page.getByText('Type the address of the printer in the shop', { exact: false }).waitFor();
  await page.getByLabel('Address of the printer').fill(printer.address);
  await counter.button('Save address').click();
  await page.getByText('Set up', { exact: true }).first().waitFor();
  await page.getByRole('switch', { name: /^Open the cash drawer/ }).click();
  await counter.button('Print a test page').click();
  await counter.said('A test page should come out');
  const [test = ''] = await papers(1);
  assert.ok(/PRINTER TEST/.test(test));
  await counter.picture('60-printer');
});

test('a sale opens the drawer and prints the kitchen ticket and the receipt', async () => {
  const { page } = counter;
  await page.getByRole('link', { name: 'Sale' }).click();
  await sell('Zinger Burger', 'Meal');
  await page.getByText('Receipt: Printed.').waitFor();
  await counter.picture('61-paid-and-printed');
  const [, drawer = '', ticket = '', receipt = ''] = await papers(4);
  assert.ok(printer.jobs[1]?.includes(drawerPulse), drawer);
  assert.ok(/KITCHEN: NOT A RECEIPT/.test(ticket));
  assert.ok(!/550/.test(ticket));
  assert.ok(/Shop 5, Main Market/.test(receipt));
  assert.ok(/TOTAL +Rs 550/i.test(receipt));
  assert.ok(!/NOT A RECEIPT|DUPLICATE/.test(receipt));
  await counter.button('Start next order').click();
});

test('a second receipt says DUPLICATE and is in the activity record', async () => {
  const { page } = counter;
  await counter.goTo('Orders');
  await counter
    .ticket('Zinger Burger, Meal')
    .getByRole('button', { name: /receipt/i })
    .click();
  await page.getByRole('dialog', { name: 'Receipt and kitchen ticket' }).waitFor();
  const before = printer.jobs.length;
  await counter.button('Print the receipt').click();
  await page.getByText(/^Receipt, copy 2/).waitFor();
  await counter.picture('62-papers');
  const words = await papers(before + 1);
  assert.ok(/DUPLICATE, COPY 2/.test(words.at(-1) ?? ''));
  await page.keyboard.press('Escape');
  await counter.goTo('Settings');
  await counter.button('Activity').click();
  await page
    .getByText(/Printed again/)
    .first()
    .waitFor();
});

test('a broken cable asks a person, and nothing prints twice by itself', async () => {
  const { page } = counter;
  const before = printer.jobs.length;
  printer.mood = 'breaks';
  await page.getByRole('link', { name: 'Sale' }).click();
  await sell('Zinger Burger', 'Single');
  await page.getByText('Receipt: Check printer.', { exact: false }).waitFor();
  await counter.button(/Check printer/).click();
  await page.getByText('Did it print?').waitFor();
  await counter.picture('63-did-it-print');
  printer.mood = 'ready';
  await page.waitForTimeout(6_000);
  assert.equal(printer.jobs.length, before);
  const row = (name: RegExp) => page.getByRole('listitem').filter({ hasText: name });
  await row(/^Kitchen ticket/)
    .getByRole('button', { name: 'Yes, it printed' })
    .click();
  await row(/^Receipt/)
    .getByRole('button', { name: 'Print again' })
    .click();
  await page.getByText('Did it print?').waitFor({ state: 'hidden' });
  const words = await papers(before + 1);
  assert.ok(/DUPLICATE, COPY 2/.test(words.at(-1) ?? ''));
  await page.keyboard.press('Escape');
  await counter.button('Start next order').click();
});

test('without paper the sale is saved, and the papers print when paper is back', async () => {
  const { page } = counter;
  const before = printer.jobs.length;
  printer.mood = 'paperOut';
  await sell('Zinger Burger', 'Single');
  await page.getByText('Receipt: Check printer. The paper is finished.').waitFor();
  assert.equal(printer.jobs.length, before);
  await counter.picture('64-no-paper');
  printer.mood = 'ready';
  await page.getByText('Receipt: Printed.').waitFor({ timeout: 12_000 });
  const words = (await papers(before + 2)).slice(before).join('\n');
  assert.ok(!/DUPLICATE/.test(words));
  await counter.button('Start next order').click();
});

test('an Urdu dish name prints as a picture, never as question marks', async () => {
  const { page } = counter;
  await counter.goTo('Products');
  await counter.button('Add product').click();
  await page.getByLabel('Name', { exact: true }).fill(urduName);
  await page.getByRole('dialog').getByLabel('Price', { exact: true }).fill('900');
  await counter.button('Save product').click();
  await counter.said('added to the menu');
  await page.getByRole('link', { name: 'Sale' }).click();
  const before = printer.jobs.length;
  await counter.addDish(urduName);
  await counter.button('Kitchen, pay later').click();
  const words = await papers(before + 1);
  assert.ok(!/1 x \?/.test(words.at(-1) ?? ''));
  assert.ok((printer.jobs.at(-1)?.length ?? 0) > 3_000);
});

test('the drawer opens with a reason, and closing the shift prints a report', async () => {
  const { page } = counter;
  await counter.goTo('Settings');
  await counter.button('Printer and sync').click();
  await page.getByRole('switch', { name: /^Print the shift report/ }).click();
  await counter.goTo('Shift');
  const before = printer.jobs.length;
  await counter.button('Open drawer').click();
  await page.getByLabel('Why').fill('Change for a customer');
  await counter.picture('65-open-drawer');
  await counter.button('Open the drawer').click();
  await counter.said('The drawer should open now');
  await papers(before + 1);
  assert.ok(printer.jobs.at(-1)?.includes(drawerPulse));
  await page.getByLabel('Cash counted, Rs').fill('5000');
  await counter.button('Close shift and log out').click();
  await counter.button('Yes, close it').click();
  const words = await papers(before + 2);
  assert.ok(/SHIFT REPORT/i.test(words.at(-1) ?? ''));
});
