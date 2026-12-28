import { isUuid, sizeNames } from '@ruby/business-rules';
import type { MenuItemSnapshot } from '@ruby/contracts';
import type { MenuItem } from '@ruby/orders';
import type { MenuRecord } from '../connection/records.ts';
import type { Transaction } from '../connection/transaction.ts';
import { giveWay } from './names.ts';

export async function readMenu(tables: Transaction): Promise<MenuItem[]> {
  const items = await tables.find('menuItems', 'position', null);
  return items.filter(({ isRemoved }) => !isRemoved).map(toItem);
}

function toItem(record: MenuRecord): MenuItem {
  const { menuItemId, category, heading, name, picture, sizeSet, sauces, isOnSale } = record;
  const prices = sizeNames[sizeSet].map((_, index) => record.prices[index] ?? null);
  return { menuItemId, category, heading, name, picture, sizeSet, sauces, isOnSale, prices };
}

/** Far more than any menu. The app refuses to add more. */
export const maximumMenuItems = 500;

export async function findMenuItem(tables: Transaction, menuItemId: string): Promise<MenuItem | undefined> {
  const saved = await tables.get('menuItems', menuItemId);
  return saved && !saved.isRemoved ? toItem(saved) : undefined;
}

/** A new item goes in front of the menu, and a known one keeps its place. Also brings back a removed item. */
async function putMenuItem(tables: Transaction, item: Omit<MenuRecord, 'position'>): Promise<void> {
  const saved = await tables.get('menuItems', item.menuItemId);
  const [first] = await tables.find('menuItems', 'position', null, 1);
  await tables.put('menuItems', { ...item, position: saved?.position ?? (first?.position ?? 0) - 10 });
}

/** Saves what a person changed here, and gives back the cloud's version that this phone last read. */
export async function saveMenuItem(tables: Transaction, item: MenuItem, isRemoved: boolean): Promise<number> {
  const cloudVersion = (await tables.get('menuItems', item.menuItemId))?.cloudVersion ?? 0;
  await putMenuItem(tables, { ...item, isRemoved, cloudVersion });
  return cloudVersion;
}

/** A new item goes to the front of the menu, as on every counter. */
export async function applyMenuItems(tables: Transaction, items: readonly MenuItemSnapshot[]): Promise<void> {
  // Removed items first, so their names are free for the others.
  for (const snapshot of items.toSorted((left, right) => Number(right.isRemoved) - Number(left.isRemoved))) {
    const { version, ...item } = snapshot;
    if (!item.isRemoved) await giveWay(tables, 'menuItems', item.name, item.menuItemId);
    await putMenuItem(tables, { ...item, cloudVersion: version });
  }
}

/** Photos on the menu that this phone does not have yet. */
export async function readMissingPictures(tables: Transaction): Promise<string[]> {
  const wanted = new Set((await readMenu(tables)).map(({ picture }) => picture).filter(isUuid));
  const missing: string[] = [];
  for (const pictureId of wanted) if (!(await tables.get('pictures', pictureId))) missing.push(pictureId);
  return missing;
}
