import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'vitest';
import { createUuidV7, rupees, toPaisa } from '@ruby/business-rules';
import { findMenuItem, readMenu, readMenuPicture, type MenuItem } from '@ruby/desktop-database';
import {
  newTestDatabase,
  testCashier,
  testManager,
  testNow,
  type TestDatabase,
} from '../../../test-support/orderFixtures.ts';
import { deleteProduct, savePicture, saveProduct } from './menu.ts';

let database: TestDatabase;
let close: () => void;
beforeEach(() => ({ database, close } = newTestDatabase()));
afterEach(() => close());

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

test('the owner’s menu is ready on a new PC', () => {
  const menu = readMenu(database);
  assert.equal(menu.length, 118);
  const zinger = menu.find((product) => product.name === 'Zinger Burger');
  assert.deepEqual(zinger?.sauces, ['Chipotle', 'Honey mustard']);
  assert.ok(menu.every((product) => product.prices.length > 0));
});

test('a manager adds, changes, removes and brings back a product', () => {
  saveProduct(database, item, testManager, testNow);
  assert.deepEqual(readMenu(database)[0], item, 'a new product is first');
  const changed = { ...item, prices: [toPaisa(50_050), rupees(900)], isOnSale: false };
  saveProduct(database, changed, testManager, testNow);
  assert.deepEqual(findMenuItem(database, item.menuItemId), changed);
  deleteProduct(database, item.menuItemId, testManager, testNow);
  assert.equal(findMenuItem(database, item.menuItemId), undefined);
  saveProduct(database, changed, testManager, testNow);
  assert.equal(readMenu(database).length, 119);
});

test('a cashier, a used name and wrong prices are refused', () => {
  assert.throws(() => saveProduct(database, item, testCashier, testNow), { code: 'staffNotAllowed' });
  assert.throws(() => saveProduct(database, { ...item, name: 'zinger burger' }, testManager, testNow), {
    code: 'nameUsed',
  });
  assert.throws(() => saveProduct(database, { ...item, prices: [rupees(1)] }, testManager, testNow), {
    code: 'pricesInvalid',
  });
});

test('only a small WebP picture is saved', () => {
  const image = new Uint8Array(200);
  assert.throws(() => savePicture(database, image, testManager, testNow), { code: 'pictureInvalid' });
  image.set(new TextEncoder().encode('RIFF1234WEBP'));
  const pictureId = savePicture(database, image, testManager, testNow);
  assert.deepEqual(new Uint8Array(readMenuPicture(database, pictureId) ?? []), image);
  assert.equal(readMenuPicture(database, 'nothing'), undefined);
});
