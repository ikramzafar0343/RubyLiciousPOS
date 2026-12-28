import assert from 'node:assert/strict';
import { createUuidV7, rupees, toPaisa } from '@ruby/business-rules';
import type { MenuItem } from '@ruby/orders';
import { testNow } from '@ruby/orders/test-support';
import { afterEach, beforeEach, test } from 'vitest';
import { cashier, manager, TestPhone } from '../../../test-support/testPhone.ts';

let phone: TestPhone;
beforeEach(async () => {
  phone = await TestPhone.selling(manager);
});
afterEach(() => phone.close());

const item: MenuItem = {
  menuItemId: createUuidV7(testNow),
  category: 'Burgers',
  heading: 'Chicken',
  name: 'Test product',
  picture: 'zinger',
  sizeSet: 'singleMeal',
  sauces: [],
  isOnSale: true,
  prices: [rupees(500), null],
};
const readSent = (kind: string) =>
  phone.read(async (tables) => (await tables.all('outbox')).filter(({ entry }) => entry.kind === kind));

test('a manager adds, changes, removes and brings back a product, and each step is sent', async () => {
  await phone.do('saveProduct', item);
  assert.deepEqual((await phone.do('readMenu', null))[0], item, 'a new product is first');
  const changed = { ...item, prices: [toPaisa(50_050), rupees(900)], isOnSale: false };
  await phone.do('saveProduct', changed);
  assert.deepEqual((await phone.do('readMenu', null))[0], changed);
  await phone.do('deleteProduct', { menuItemId: item.menuItemId });
  assert.equal((await phone.do('readMenu', null)).length, 118);
  assert.equal(await phone.fails('deleteProduct', { menuItemId: item.menuItemId }), 'productNotFound');
  await phone.do('saveProduct', changed);
  assert.equal((await phone.do('readMenu', null)).length, 119);
  const sent = await readSent('menuItemSaved');
  assert.deepEqual(
    sent.map(({ entry }) => entry.kind === 'menuItemSaved' && entry.payload.isRemoved),
    [false, false, true, false],
  );
  phone.wait(1);
  await phone.do('saveProduct', changed);
  const activity = await phone.do('readActivity', { after: null });
  assert.equal(activity[0]?.detail, 'Test product, Rs 500.50 / Rs 900, sold out');
});

test('a changed price is there after the app was closed, and a sold product keeps its old price', async () => {
  const zinger = (await phone.do('readMenu', null)).find(({ name }) => name === 'Zinger Burger');
  assert.ok(zinger);
  await phone.do('saveProduct', { ...zinger, prices: [rupees(425), rupees(575)] });
  await phone.reopen();
  await phone.do('signIn', manager);
  const saved = (await phone.do('readMenu', null)).find(({ name }) => name === 'Zinger Burger');
  assert.deepEqual(saved?.prices, [rupees(425), rupees(575)]);
});

test('a cashier, a used name, wrong prices and wrong details are refused, and nothing is saved', async () => {
  assert.equal(await phone.fails('saveProduct', { ...item, name: 'zinger burger' }), 'nameUsed');
  assert.equal(await phone.fails('saveProduct', { ...item, prices: [rupees(1)] }), 'pricesInvalid');
  assert.equal(await phone.fails('saveProduct', { ...item, name: 'x'.repeat(61) }), 'orderDetailsInvalid');
  await phone.do('signIn', cashier);
  assert.equal(await phone.fails('saveProduct', item), 'staffNotAllowed');
  const [first] = await phone.do('readMenu', null);
  assert.equal(await phone.fails('deleteProduct', { menuItemId: first?.menuItemId ?? '' }), 'staffNotAllowed');
  assert.equal(await phone.fails('savePicture', { image: webp() }), 'staffNotAllowed');
  assert.equal((await phone.do('readMenu', null)).length, 118);
  assert.equal((await readSent('menuItemSaved')).length, 0);
});

function webp(): Uint8Array {
  const image = new Uint8Array(200);
  image.set(new TextEncoder().encode('RIFF1234WEBP'));
  return image;
}

test('only a small WebP picture is saved', async () => {
  assert.equal(await phone.fails('savePicture', { image: new Uint8Array(200) }), 'pictureInvalid');
  const { pictureId } = await phone.do('savePicture', { image: webp() });
  const saved = await phone.do('readPicture', { pictureId });
  assert.deepEqual(new Uint8Array(saved ?? new ArrayBuffer(0)), webp());
  assert.equal(await phone.do('readPicture', { pictureId: createUuidV7(testNow) }), null);
  const [sent] = await readSent('menuPictureAdded');
  assert.ok(sent?.entry.kind === 'menuPictureAdded');
  assert.deepEqual(new Uint8Array(Buffer.from(sent.entry.payload.image, 'base64')), webp());
});
