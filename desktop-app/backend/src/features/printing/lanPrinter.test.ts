import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'vitest';
import { FakePrinter } from '../../../test-support/fakePrinter.ts';
import { lanPrinter } from './lanPrinter.ts';
import { readPrinterAddress } from './privateAddress.ts';

const paper = Uint8Array.from({ length: 200_000 }, (_, index) => 0x20 + (index % 90));
const times = { connectMs: 500, sendMs: 2_000, answerMs: 100, finishMs: 300 };

let device: FakePrinter;
beforeEach(async () => {
  device = await FakePrinter.start();
});
afterEach(() => device.stop());

const print = () => lanPrinter(readPrinterAddress(device.address), times).print(paper);

test('a printer that answers confirms the paper', async () => {
  assert.deepEqual(await print(), { kind: 'confirmed' });
  assert.ok(device.jobs[0]?.equals(Buffer.from(paper)));
});

test('a silent printer is never called ready or finished', async () => {
  device.mood = 'silent';
  assert.deepEqual(await print(), { kind: 'sent' });
  assert.equal(device.jobs[0]?.length, paper.length);
});

test('without paper nothing is sent', async () => {
  device.mood = 'paperOut';
  assert.deepEqual(await print(), { kind: 'notSent', problem: 'paperOut' });
  assert.equal(device.jobs.length, 0);
});

test('paper that ends or a cable that breaks in the middle leaves an unknown paper', async () => {
  device.mood = 'paperEnds';
  assert.deepEqual(await print(), { kind: 'unknown', problem: 'paperOut' });
  device.mood = 'breaks';
  assert.equal((await print()).kind, 'unknown');
});

test('a printer that is switched off got nothing', async () => {
  const place = readPrinterAddress(device.address);
  await device.stop();
  assert.deepEqual(await lanPrinter(place, times).print(paper), { kind: 'notSent', problem: 'notReachable' });
  device = await FakePrinter.start();
});

test('only an address inside the shop is allowed', () => {
  assert.deepEqual(readPrinterAddress('192.168.1.50'), { host: '192.168.1.50', port: 9_100 });
  assert.deepEqual(readPrinterAddress('172.31.0.9:9101'), { host: '172.31.0.9', port: 9_101 });
  const wrong = ['8.8.8.8', '172.32.0.1', '192.168.1', 'printer.example', '10.0.0.1:0', '10.0.0.1:99999', '::1', ''];
  for (const address of wrong) {
    assert.throws(() => readPrinterAddress(address), { code: 'printerAddressInvalid' }, address);
  }
});
