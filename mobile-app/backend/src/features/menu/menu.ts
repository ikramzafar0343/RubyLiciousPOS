import { createUuidV7, formatRupees, RuleError, sizeNames } from '@ruby/business-rules';
import { maximumPictureBytes } from '@ruby/contracts';
import {
  findMenuItem,
  isNameUsed,
  maximumMenuItems,
  readMenu,
  saveMenuItem,
  write,
  type Staff,
  type Transaction,
} from '@ruby/mobile-database';
import type { MenuItem } from '@ruby/orders';
import { addToOutbox } from '../outbox/addToOutbox.ts';
import { authorise, logActivity } from '../staff/approval.ts';

/** The same rules as on the counter. The whole item is sent, so the cloud needs no older change to understand it. */
export const saveProduct = (database: IDBDatabase, item: MenuItem, staff: Staff, now: Date): Promise<void> =>
  write(database, async (tables) => {
    await allowMenu(tables, staff, item.menuItemId, item.name, now);
    const saved = await findMenuItem(tables, item.menuItemId);
    if (!saved && (await readMenu(tables)).length >= maximumMenuItems) {
      throw new RuleError('menuFull', `The menu can have at most ${maximumMenuItems} products`);
    }
    if (item.prices.length !== sizeNames[item.sizeSet].length) {
      throw new RuleError('pricesInvalid', 'Each size needs its own price field');
    }
    if (await isNameUsed(tables, 'menuItems', item.name, item.menuItemId)) {
      throw new RuleError('nameUsed', 'Another product already has this name');
    }
    await saveAndSend(tables, item, false, staff, now);
    await logActivity(tables, staff, saved ? 'productEdited' : 'productAdded', item.menuItemId, describe(item), now);
  });

async function saveAndSend(
  tables: Transaction,
  item: MenuItem,
  isRemoved: boolean,
  { staffId }: Staff,
  now: Date,
): Promise<void> {
  const seenVersion = await saveMenuItem(tables, item, isRemoved);
  const { menuItemId: recordId, ...fields } = item;
  await addToOutbox(
    tables,
    { kind: 'menuItemSaved', recordId, staffId, payload: { ...fields, isRemoved, seenVersion } },
    now,
  );
}

function describe({ name, prices, isOnSale }: MenuItem): string {
  const known = prices.flatMap((price) => (price === null ? [] : [formatRupees(price)]));
  return [name, known.length > 0 ? known.join(' / ') : 'no price', isOnSale ? 'on sale' : 'sold out'].join(', ');
}

export const deleteProduct = (database: IDBDatabase, menuItemId: string, staff: Staff, now: Date): Promise<void> =>
  write(database, async (tables) => {
    const item = await findMenuItem(tables, menuItemId);
    if (!item) throw new RuleError('productNotFound', 'This product is not on the menu any more');
    await allowMenu(tables, staff, menuItemId, item.name, now);
    await saveAndSend(tables, item, true, staff, now);
    await logActivity(tables, staff, 'productRemoved', menuItemId, item.name, now);
  });

/** Keeps a photo the manager chose. The screen has already made it a small WebP picture. */
export async function savePicture(database: IDBDatabase, image: Uint8Array, staff: Staff, now: Date): Promise<string> {
  const pictureId = createUuidV7(now);
  if (!isWebp(image) || image.length > maximumPictureBytes) {
    throw new RuleError('pictureInvalid', 'This picture cannot be used');
  }
  await write(database, async (tables) => {
    await allowMenu(tables, staff, pictureId, 'picture', now);
    await tables.put('pictures', { pictureId, image: image.slice().buffer });
    const payload = { image: base64Of(image) };
    const { staffId } = staff;
    await addToOutbox(tables, { kind: 'menuPictureAdded', recordId: pictureId, staffId, payload }, now);
  });
  return pictureId;
}

const base64Of = (bytes: Uint8Array): string => btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''));

function isWebp(image: Uint8Array): boolean {
  const word = (start: number): string => String.fromCharCode(...image.subarray(start, start + 4));
  return image.length >= 100 && word(0) === 'RIFF' && word(8) === 'WEBP';
}

const allowMenu = (tables: Transaction, staff: Staff, recordId: string, detail: string, now: Date) =>
  authorise(tables, { staff, manager: null }, { action: 'manageMenu', recordId, reason: null, detail }, now);
