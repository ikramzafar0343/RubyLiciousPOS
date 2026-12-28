import assert from 'node:assert/strict';
import { createUuidV7 } from '@ruby/business-rules';
import { addLine, newCart, newLine, toNewOrder, unchanged, type Cart } from '@ruby/orders';
import type { Paper } from '@ruby/receipt';
import { test } from 'vitest';
import { TestPhone } from '../../../test-support/testPhone.ts';
import { PrintFailed, SerialPrinter, type Serial, type SerialPort } from '../../printing/serialPrinter.ts';
import { giveUpOpenPrints } from './prints.ts';

const newId = (): string => createUuidV7(new Date());
const wordsOf = (paper: Paper): string => paper.map((part) => ('text' in part ? part.text : '')).join('\n');

async function savedOrder(phone: TestPhone): Promise<Cart> {
  const [first] = await phone.do('readMenu', null);
  assert.ok(first);
  const line = newLine(
    first,
    first.prices.findIndex((price) => price !== null),
  );
  assert.ok(line);
  const cart = { ...newCart(), lines: addLine([], line) };
  await phone.do('saveOrder', toNewOrder(cart, 'kitchen', null));
  return cart;
}

test('the second receipt says duplicate, and an unpaid one is never a receipt', async () => {
  const phone = await TestPhone.selling();
  const { orderId } = await savedOrder(phone);
  const print = async (): Promise<string> => {
    const printJobId = newId();
    const { paper } = await phone.do('startPrint', { printJobId, document: 'receipt', orderId });
    await phone.do('finishPrint', { printJobId, state: 'sent' });
    return wordsOf(paper);
  };
  const first = await print();
  assert.match(first, /UNPAID: NOT A RECEIPT/);
  assert.doesNotMatch(first, /DUPLICATE/);
  assert.match(await print(), /DUPLICATE, COPY 2/);
  assert.equal((await phone.do('readPrints', { orderId })).length, 2);
  await phone.close();
});

test('a paper that failed does not count, and a changed order prints only the change', async () => {
  const phone = await TestPhone.selling();
  const { orderId } = await savedOrder(phone);
  const print = async (state: 'sent' | 'failed'): Promise<string> => {
    const printJobId = newId();
    const { paper } = await phone.do('startPrint', { printJobId, document: 'kitchen_ticket', orderId });
    await phone.do('finishPrint', { printJobId, state });
    phone.wait(1);
    return wordsOf(paper);
  };
  await print('failed');
  assert.doesNotMatch(await print('sent'), /DUPLICATE|ADD/);
  const order = await phone.do('readOrder', { orderId });
  const lines = order.lines.map((line) => ({ ...line, quantity: line.quantity + 2 }));
  await phone.do('changeOrder', { change: { ...unchanged(order), lines }, manager: null });
  const changed = await print('sent');
  assert.match(changed, /CHANGED ORDER/);
  assert.match(changed, /ADD 2 x/);
  assert.match(await print('sent'), /DUPLICATE, COPY 2/);
  await phone.close();
});

test('a paper that was on its way when the app closed must be checked by a person', async () => {
  const phone = await TestPhone.selling();
  const { orderId } = await savedOrder(phone);
  const printJobId = newId();
  await phone.do('startPrint', { printJobId, document: 'receipt', orderId });
  await giveUpOpenPrints(phone.app.database);
  assert.equal((await phone.do('readStatus', null)).printer.toCheck, 1);
  await phone.do('finishPrint', { printJobId, state: 'confirmed' });
  assert.equal((await phone.do('readStatus', null)).printer.toCheck, 0);
  await phone.close();
});

/** A printer that takes `limit` bytes and then loses the connection. */
function fakePrinter(limit: number): { readonly serial: Serial; readonly taken: number[] } {
  const taken: number[] = [];
  const port: SerialPort = {
    open: () => (limit < 0 ? Promise.reject(new Error('off')) : Promise.resolve()),
    close: () => Promise.resolve(),
    get writable() {
      return new WritableStream<Uint8Array>({
        write: (bytes) => {
          if (taken.length + bytes.length > limit) throw new Error('lost');
          taken.push(...bytes);
        },
      });
    },
  };
  return { taken, serial: { getPorts: () => Promise.resolve([port]), requestPort: () => Promise.resolve(port) } };
}

test('the printer gets every byte in order, and a lost connection is told truthfully', async () => {
  const bytes = Uint8Array.from({ length: 2_000 }, (_, index) => index % 251);
  const good = fakePrinter(10_000);
  const printer = new SerialPrinter(good.serial);
  assert.ok(await printer.find());
  await Promise.all([printer.send(bytes), printer.send(bytes)]);
  assert.deepEqual(good.taken, [...bytes, ...bytes]);

  const stateAfter = async (limit: number): Promise<string> => {
    const broken = new SerialPrinter(fakePrinter(limit).serial);
    await broken.find();
    return broken.send(bytes).then(
      () => 'sent',
      (error: unknown) => (error instanceof PrintFailed ? error.state : 'other'),
    );
  };
  assert.equal(await stateAfter(-1), 'failed');
  assert.equal(await stateAfter(1_000), 'unknown');
});
