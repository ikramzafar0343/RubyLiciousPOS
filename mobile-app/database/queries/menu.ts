import { isUuid, numberedName, sizeNames } from '@ruby/business-rules';
import type { MenuItemSnapshot } from '@ruby/contracts';
import type { MenuItem } from '@ruby/orders';
import type { Transaction } from '../connection/transaction.ts';

export async function readMenu(tables: Transaction): Promise<MenuItem[]> {
  const items = await tables.find('menuItems', 'position', null);
  return items
    .filter(({ isRemoved }) => !isRemoved)
    .map(({ menuItemId, category, heading, name, picture, sizeSet, sauces, isOnSale, prices }) => ({
      ...{ menuItemId, category, heading, name, picture, sizeSet, sauces, isOnSale },
      prices: sizeNames[sizeSet].map((_, index) => prices[index] ?? null),
    }));
}

/** A new item goes to the front of the menu, as on every counter. */
export async function applyMenuItems(tables: Transaction, items: readonly MenuItemSnapshot[]): Promise<void> {
  // Removed items first, so their names are free for the others.
  for (const snapshot of items.toSorted((left, right) => Number(right.isRemoved) - Number(left.isRemoved))) {
    const { version, ...item } = snapshot;
    if (!item.isRemoved) await giveWay(tables, item.name, item.menuItemId);
    const saved = await tables.get('menuItems', item.menuItemId);
    const [first] = await tables.find('menuItems', 'position', null, 1);
    const position = saved?.position ?? (first?.position ?? 0) - 10;
    await tables.put('menuItems', { ...item, cloudVersion: version, position });
  }
}

/** Another item here still has this name. It gets a number, as the cloud gives it too. */
async function giveWay(tables: Transaction, name: string, menuItemId: string): Promise<void> {
  const others = (await tables.all('menuItems')).filter((item) => !item.isRemoved && item.menuItemId !== menuItemId);
  const names = new Set(others.map((item) => item.name.toLowerCase()));
  const sameName = others.filter((item) => item.name.toLowerCase() === name.toLowerCase());
  for (const item of sameName) {
    let copy = 2;
    while (names.has(numberedName(name, copy, 60).toLowerCase())) copy += 1;
    const newName = numberedName(name, copy, 60);
    names.add(newName.toLowerCase());
    await tables.put('menuItems', { ...item, name: newName });
  }
}

/** Photos on the menu that this phone does not have yet. */
export async function readMissingPictures(tables: Transaction): Promise<string[]> {
  const wanted = new Set((await readMenu(tables)).map(({ picture }) => picture).filter(isUuid));
  const missing: string[] = [];
  for (const pictureId of wanted) if (!(await tables.get('pictures', pictureId))) missing.push(pictureId);
  return missing;
}
