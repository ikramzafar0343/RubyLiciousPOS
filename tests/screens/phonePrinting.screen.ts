import assert from 'node:assert/strict';
import { afterAll, afterEach, beforeAll, test } from 'vitest';
import type { Shop } from '../support/shop.ts';
import { PhoneWindow } from './phoneWindow.ts';
import { openPhoneShop, startPhone } from './readyPhone.ts';

interface FakePrinter {
  /** How many bytes came out, for each paper. */
  readonly papers: number[];
  /** The connection breaks after this many bytes. */
  breaksAfter: number;
}
type PrinterWindow = Window & { fakePrinter: FakePrinter };

let shop: Shop;
const phone = new PhoneWindow();
beforeAll(async () => {
  shop = await openPhoneShop();
  phone.beforeOpen = addFakePrinter;
  await startPhone(phone, shop);
}, 60_000);
afterEach(() => {
  assert.deepEqual(phone.errors, []);
});
afterAll(async () => {
  await phone.dispose();
  await shop.close();
});

/** Stands in for Web Serial. Only a real phone with a real printer can prove the rest. */
function addFakePrinter(): void {
  const printer: FakePrinter = { papers: [], breaksAfter: Infinity };
  const port = {
    open: () => {
      let bytes = 0;
      const at = printer.papers.push(0) - 1;
      port.writable = new WritableStream<Uint8Array>({
        write: (piece) => {
          if (bytes + piece.length > printer.breaksAfter) throw new Error('The connection is lost');
          bytes += piece.length;
          printer.papers[at] = bytes;
        },
      });
      return Promise.resolve();
    },
    close: () => Promise.resolve(),
    writable: null as WritableStream<Uint8Array> | null,
  };
  Object.assign(window, { fakePrinter: printer });
  Object.defineProperty(navigator, 'serial', {
    value: { getPorts: () => Promise.resolve([]), requestPort: () => Promise.resolve(port) },
  });
}

const paper = (words: RegExp) => phone.page.getByRole('listitem').filter({ hasText: words });
const papers = () => phone.page.evaluate(() => (window as unknown as PrinterWindow).fakePrinter.papers);

test('a printer is chosen with a tap and prints a test page', async () => {
  await phone.button(/Open this phone$/).tap();
  await phone.button('Choose printer').tap();
  await phone.button('42').tap();
  await phone.button('Print a test page').tap();
  await phone.said('Test page: Sent to printer');
  assert.ok(((await papers())[0] ?? 0) > 1_000, 'the test page has a picture and words');
  await phone.button('Print a test page').scrollIntoViewIfNeeded();
  await phone.picture('30-printer');
  await phone.page.goBack();
});

test('when the connection breaks in the middle, a person says what came out', async () => {
  const { page } = phone;
  await phone.addDish('Zinger Burger', 'Single');
  await phone.button(/View order/).tap();
  await phone.button('Exact').tap();
  await phone.button('Take cash, Rs 400').tap();
  await phone.button('Kitchen ticket').tap();
  await paper(/^Kitchen ticket, M1-001, .*Sent to printer$/).waitFor();
  await page.evaluate(() => {
    (window as unknown as PrinterWindow).fakePrinter.breaksAfter = 1_200;
  });
  await phone.button('Print receipt').tap();
  await page.getByText('Did this paper come out?').waitFor();
  assert.equal(await phone.button('Print receipt').isDisabled(), true, 'nothing prints twice before the answer');
  await phone.button('No, it did not').scrollIntoViewIfNeeded();
  await phone.picture('31-check-printer');
  assert.deepEqual(await phone.layoutFaults(), []);
  await phone.button('No, it did not').tap();
  await paper(/^Receipt, M1-001, .*Not printed$/).waitFor();
  await page.evaluate(() => {
    (window as unknown as PrinterWindow).fakePrinter.breaksAfter = Infinity;
  });
  await phone.button('Print receipt').tap();
  await paper(/^Receipt, M1-001, .*Sent to printer$/).waitFor();
  assert.equal((await papers()).length, 4);
});

test('a picture that staff added to a dish is shown from the phone', async () => {
  const answer = await phone.page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    const pictureId = '01900000-0000-7000-8000-0000000000aa';
    const image = await (await fetch('/logo.webp')).arrayBuffer();
    const database = await new Promise<IDBDatabase>((resolve) => {
      const request = indexedDB.open('ruby-licious-pos');
      request.onsuccess = () => resolve(request.result);
    });
    await new Promise<void>((resolve) => {
      const change = database.transaction('pictures', 'readwrite');
      change.objectStore('pictures').put({ pictureId, image });
      change.oncomplete = () => resolve();
    });
    database.close();
    const saved = await fetch(`/saved-pictures/${pictureId}.webp`);
    const missing = await fetch('/saved-pictures/01900000-0000-7000-8000-0000000000bb.webp');
    return { size: (await saved.arrayBuffer()).byteLength === image.byteLength, missing: missing.status };
  });
  assert.deepEqual(answer, { size: true, missing: 404 });
  // Chrome writes a line for the picture that is missing on purpose.
  phone.errors.length = 0;
});
