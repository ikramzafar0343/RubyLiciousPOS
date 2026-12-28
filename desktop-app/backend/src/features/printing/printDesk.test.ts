import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'vitest';
import { countPrintJobs, readPapersOfOrder, readPapersToCheck, type SqliteDatabase } from '@ruby/desktop-database';
import { FakePrinter } from '../../../test-support/fakePrinter.ts';
import {
  makeOrder,
  newTestDatabase,
  testCashier,
  testNow,
  testStaffId,
  readRows,
} from '../../../test-support/orderFixtures.ts';
import type { NewOrderRequest } from '../orders/newOrderRequest.ts';
import { saveNewOrder } from '../orders/saveNewOrder.ts';
import { lanPrinter } from './lanPrinter.ts';
import { PrintDesk } from './printDesk.ts';
import { readPrinterAddress } from './privateAddress.ts';
import { printOrderPaper, settlePaper } from './queuePapers.ts';

const times = { connectMs: 500, sendMs: 2_000, answerMs: 100, finishMs: 300 };
let database: SqliteDatabase;
let close: () => void;
let device: FakePrinter;
let desk: PrintDesk | null = null;
let clock = testNow;
const faults: string[] = [];

beforeEach(async () => {
  ({ database, close } = newTestDatabase());
  device = await FakePrinter.start();
  database
    .prepare("UPDATE counter_settings SET printer_connection = 'network', printer_address = ?, opens_drawer = 1")
    .run(device.address);
  clock = testNow;
  faults.length = 0;
});
afterEach(async () => {
  await desk?.stop();
  desk = null;
  await device.stop();
  close();
  assert.deepEqual(faults, []);
});

const startDesk = (): PrintDesk =>
  (desk = new PrintDesk({
    database,
    now: () => clock,
    reportFault: (place) => faults.push(place),
    artist: { drawTexts: () => Promise.resolve(new Map()), drawLogo: () => Promise.resolve(null) },
    openPrinter: ({ address }) => lanPrinter(readPrinterAddress(address ?? ''), times),
  }));

async function until(isTrue: () => boolean): Promise<void> {
  const end = Date.now() + 5_000;
  while (!isTrue()) {
    if (Date.now() > end) throw new Error('It did not happen in 5 seconds');
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

function sell(parts: Partial<NewOrderRequest> = {}): string {
  const order = makeOrder(parts);
  saveNewOrder(database, order, testStaffId, clock);
  desk?.wake();
  return order.orderId;
}

const statesOf = (orderId: string): string[] =>
  readPapersOfOrder(database, orderId).map(({ document, copyNumber, state }) => `${document} ${copyNumber} ${state}`);

test('a cash sale opens the drawer first, then prints the ticket and the receipt', async () => {
  startDesk();
  const orderId = sell();
  await until(() => device.jobs.length === 3 && countPrintJobs(database).waiting === 0);
  assert.ok(device.jobs[0]?.includes(Buffer.of(0x1b, 0x70)));
  assert.match(device.words(1), /KITCHEN: NOT A RECEIPT[^]*2 x Test burger/);
  assert.match(device.words(2), /Ruby Licious[^]*TOTAL +Rs 1,350[^]*Change +Rs 150/);
  assert.deepEqual(statesOf(orderId), ['receipt 1 confirmed', 'kitchen_ticket 1 confirmed']);
  assert.equal(desk?.status().problem, null);
});

test('30 sales in a row are printed one at a time and none twice', async () => {
  startDesk();
  for (let count = 0; count < 30; count += 1) sell();
  await until(() => countPrintJobs(database).waiting === 0);
  assert.equal(device.jobs.length, 90);
  assert.equal(device.mostAtOnce, 1);
  const numbers = Array.from({ length: 90 }, (_, index) => /D1-\d+/.exec(device.words(index))?.[0]).filter(Boolean);
  assert.equal(new Set(numbers).size, 30);
});

test('papers wait while the printer has no paper, and come out by themselves', async () => {
  device.mood = 'paperOut';
  startDesk();
  const orderId = sell({ payment: null });
  await until(() => desk?.status().problem === 'paperOut');
  assert.deepEqual(statesOf(orderId), ['kitchen_ticket 1 queued']);
  device.mood = 'ready';
  desk?.wake();
  await until(() => statesOf(orderId)[0] === 'kitchen_ticket 1 confirmed');
  assert.equal(device.jobs.length, 1);
});

test('a paper that may have come out is never printed again by itself', async () => {
  device.mood = 'paperEnds';
  startDesk();
  const orderId = sell({ payment: null });
  await until(() => desk?.status().toCheck === 1);
  device.mood = 'ready';
  desk?.wake();
  await new Promise((resolve) => setTimeout(resolve, 200));
  assert.equal(device.jobs.length, 1);

  const [paper] = readPapersToCheck(database, 5);
  assert.ok(paper);
  const answer = { printJobId: paper.printJobId, answer: 'printAgain' } as const;
  settlePaper(database, answer, testCashier, clock);
  settlePaper(database, answer, testCashier, clock);
  desk?.wake();
  await until(() => device.jobs.length === 2);
  assert.match(device.words(1), /DUPLICATE, COPY 2/);
  await until(() => countPrintJobs(database).waiting === 0);
  assert.deepEqual(statesOf(orderId), ['kitchen_ticket 2 confirmed', 'kitchen_ticket 1 unknown']);
  assert.equal(countPrintJobs(database).toCheck, 0);
});

test('after a crash in the middle of a paper a person is asked', () => {
  const orderId = sell({ payment: null });
  database.exec("UPDATE print_jobs SET state = 'sending'");
  startDesk();
  assert.deepEqual(statesOf(orderId), ['kitchen_ticket 1 unknown']);
  assert.equal(readPapersToCheck(database, 5)[0]?.problem, 'interrupted');
});

test('a paper that is 30 minutes late waits for a person, and is no duplicate when it prints', async () => {
  const orderId = sell({ payment: null });
  clock = new Date(testNow.getTime() + 31 * 60_000);
  startDesk();
  await until(() => desk?.status().toCheck === 1);
  assert.equal(device.jobs.length, 0);
  const printJobId = readPapersToCheck(database, 5)[0]?.printJobId ?? '';
  settlePaper(database, { printJobId, answer: 'printAgain' }, testCashier, clock);
  desk?.wake();
  await until(() => statesOf(orderId)[0] === 'kitchen_ticket 1 confirmed');
  assert.doesNotMatch(device.words(0), /DUPLICATE/);
});

test('a drawer never opens late', async () => {
  device.mood = 'paperOut';
  startDesk();
  sell({ stage: 'held' });
  await until(() => desk?.status().problem === 'paperOut' && countPrintJobs(database).waiting === 1);
  device.mood = 'ready';
  desk?.wake();
  await until(() => countPrintJobs(database).waiting === 0);
  assert.equal(device.jobs.length, 1, 'only the receipt');
  assert.match(device.words(0), /TOTAL/);
});

test('words that cannot be printed stop only their own paper', async () => {
  startDesk();
  const [line] = makeOrder().lines;
  assert.ok(line);
  const orderId = sell({ payment: null, lines: [{ ...line, itemName: '\u0628\u0631\u06AF\u0631' }] });
  const next = sell({ payment: null });
  await until(() => statesOf(next)[0] === 'kitchen_ticket 1 confirmed');
  assert.deepEqual(statesOf(orderId), ['kitchen_ticket 1 failed']);
  assert.equal(readPapersToCheck(database, 5)[0]?.problem, 'textCannotPrint');
});

test('a receipt that a person asks for again is a duplicate, and the activity shows it', async () => {
  startDesk();
  const orderId = sell();
  printOrderPaper(database, { orderId, document: 'receipt' }, testCashier, clock);
  desk?.wake();
  await until(() => device.jobs.length === 4);
  assert.match(device.words(3), /DUPLICATE, COPY 2/);
  assert.equal(readRows(database, "SELECT 1 FROM activity_log WHERE action = 'paperReprinted'").length, 1);
});
