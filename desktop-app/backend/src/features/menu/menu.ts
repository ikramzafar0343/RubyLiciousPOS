import { createUuidV7, formatRupees, RuleError, sizeNames, type StaffAction } from '@ruby/business-rules';
import {
  countMenuItems,
  findMenuItem,
  inTransaction,
  isMenuNameUsed,
  maximumMenuItems,
  removeMenuItem,
  saveMenuItem,
  saveMenuPicture,
  type MenuItem,
  type SqliteDatabase,
  type Staff,
} from '@ruby/desktop-database';
import { authorise, logActivity } from '../staff/approval.ts';

export const maximumPictureBytes = 40 * 1024;

export function saveProduct(database: SqliteDatabase, item: MenuItem, staff: Staff, now: Date): void {
  inTransaction(database, () => {
    allowMenu(database, staff, item.menuItemId, item.name, now);
    const saved = findMenuItem(database, item.menuItemId);
    if (!saved && countMenuItems(database) >= maximumMenuItems) {
      throw new RuleError('menuFull', `The menu can have at most ${maximumMenuItems} products`);
    }
    if (item.prices.length !== sizeNames[item.sizeSet].length) {
      throw new RuleError('pricesInvalid', 'Each size needs its own price field');
    }
    if (isMenuNameUsed(database, item.name, item.menuItemId)) {
      throw new RuleError('nameUsed', 'Another product already has this name');
    }
    saveMenuItem(database, item);
    logActivity(database, staff, saved ? 'productEdited' : 'productAdded', item.menuItemId, describe(item), now);
  });
}

function describe(item: MenuItem): string {
  const prices = item.prices.flatMap((price) => (price === null ? [] : [formatRupees(price)]));
  return [item.name, prices.length > 0 ? prices.join(' / ') : 'no price', item.isOnSale ? 'on sale' : 'sold out'].join(
    ', ',
  );
}

export function deleteProduct(database: SqliteDatabase, menuItemId: string, staff: Staff, now: Date): void {
  inTransaction(database, () => {
    const item = findMenuItem(database, menuItemId);
    if (!item) throw new RuleError('productNotFound', 'This product is not on the menu any more');
    allowMenu(database, staff, menuItemId, item.name, now);
    removeMenuItem(database, menuItemId);
    logActivity(database, staff, 'productRemoved', menuItemId, item.name, now);
  });
}

/** Keeps a photo the manager chose. The screen has already made it a small WebP picture. */
export function savePicture(database: SqliteDatabase, image: Uint8Array, staff: Staff, now: Date): string {
  const pictureId = createUuidV7(now);
  if (!isWebp(image) || image.length > maximumPictureBytes) {
    throw new RuleError('pictureInvalid', 'This picture cannot be used');
  }
  inTransaction(database, () => {
    allowMenu(database, staff, pictureId, 'picture', now);
    saveMenuPicture(database, pictureId, image, now.toISOString());
  });
  return pictureId;
}

function isWebp(image: Uint8Array): boolean {
  const word = (start: number): string => String.fromCharCode(...image.subarray(start, start + 4));
  return image.length >= 100 && word(0) === 'RIFF' && word(8) === 'WEBP';
}

const menuAction: StaffAction = 'manageMenu';
function allowMenu(database: SqliteDatabase, staff: Staff, recordId: string, detail: string, now: Date): void {
  authorise(database, { staff, manager: null }, { action: menuAction, recordId, reason: null, detail }, now);
}
