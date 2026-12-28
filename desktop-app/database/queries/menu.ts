import { sizeNames, type Paisa, type SizeSet } from '@ruby/business-rules';
import type { SqliteDatabase } from '../connection/sqliteDatabase.ts';

export interface MenuItem {
  readonly menuItemId: string;
  readonly category: string;
  readonly heading: string;
  readonly name: string;
  readonly picture: string;
  readonly sizeSet: SizeSet;
  readonly sauces: readonly string[];
  readonly isOnSale: boolean;
  /** One price for each size of the set. Null when the price is not set yet. */
  readonly prices: ReadonlyArray<Paisa | null>;
}

interface MenuRow extends Omit<MenuItem, 'sauces' | 'isOnSale' | 'prices'> {
  readonly sauces: string;
  readonly isOnSale: number;
  readonly prices: string;
}

/** Far more than any menu. The app refuses to add more. */
export const maximumMenuItems = 500;

const menuColumns = `menu_item_id AS menuItemId, category, heading, name, picture, size_set AS sizeSet, sauces,
  is_on_sale AS isOnSale,
  (SELECT json_group_array(json_array(size_index, price_paisa)) FROM menu_prices
   WHERE menu_prices.menu_item_id = menu_items.menu_item_id) AS prices`;

export function readMenu(database: SqliteDatabase): MenuItem[] {
  const rows = database
    .prepare(
      `SELECT ${menuColumns} FROM menu_items WHERE is_removed = 0
       ORDER BY position, menu_item_id LIMIT ${maximumMenuItems}`,
    )
    .all() as MenuRow[];
  return rows.map(toMenuItem);
}

export function findMenuItem(database: SqliteDatabase, menuItemId: string): MenuItem | undefined {
  const row = database
    .prepare(`SELECT ${menuColumns} FROM menu_items WHERE menu_item_id = ? AND is_removed = 0`)
    .get(menuItemId) as MenuRow | undefined;
  return row && toMenuItem(row);
}

function toMenuItem(row: MenuRow): MenuItem {
  const saved = JSON.parse(row.prices) as Array<[number, Paisa]>;
  const prices: Array<Paisa | null> = sizeNames[row.sizeSet].map(() => null);
  for (const [index, price] of saved) if (index < prices.length) prices[index] = price;
  return { ...row, sauces: JSON.parse(row.sauces) as string[], isOnSale: row.isOnSale === 1, prices };
}

/** The cloud's version of an item that this PC last read. 0 when the cloud has not told about it. */
export function readMenuVersion(database: SqliteDatabase, menuItemId: string): number {
  const row = database
    .prepare('SELECT cloud_version AS version FROM menu_items WHERE menu_item_id = ?')
    .get(menuItemId);
  return (row as { version: number } | undefined)?.version ?? 0;
}

export function countMenuItems(database: SqliteDatabase): number {
  const row = database.prepare('SELECT count(*) AS total FROM menu_items WHERE is_removed = 0').get();
  return (row as { total: number }).total;
}

/** Adds the item in front of the menu, or changes it in its place. Also brings back a removed item. */
export function saveMenuItem(database: SqliteDatabase, item: MenuItem): void {
  writeMenuItem(database, item, { isRemoved: false, cloudVersion: readMenuVersion(database, item.menuItemId) });
}

export function writeMenuItem(
  database: SqliteDatabase,
  item: MenuItem,
  state: { readonly isRemoved: boolean; readonly cloudVersion: number },
): void {
  database
    .prepare(
      `INSERT INTO menu_items (menu_item_id, category, heading, name, picture, size_set, sauces, is_on_sale,
                               is_removed, cloud_version, position)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, (SELECT coalesce(min(position), 0) - 10 FROM menu_items))
       ON CONFLICT (menu_item_id) DO UPDATE SET
         category = excluded.category, heading = excluded.heading, name = excluded.name, picture = excluded.picture,
         size_set = excluded.size_set, sauces = excluded.sauces, is_on_sale = excluded.is_on_sale,
         is_removed = excluded.is_removed, cloud_version = excluded.cloud_version`,
    )
    .run(
      item.menuItemId,
      item.category,
      item.heading,
      item.name,
      item.picture,
      item.sizeSet,
      JSON.stringify(item.sauces),
      item.isOnSale ? 1 : 0,
      state.isRemoved ? 1 : 0,
      state.cloudVersion,
    );
  database.prepare('DELETE FROM menu_prices WHERE menu_item_id = ?').run(item.menuItemId);
  const savePrice = database.prepare(
    'INSERT INTO menu_prices (menu_item_id, size_index, price_paisa) VALUES (?, ?, ?)',
  );
  item.prices.forEach((price, index) => {
    if (price !== null) savePrice.run(item.menuItemId, index, price);
  });
}

export function removeMenuItem(database: SqliteDatabase, menuItemId: string): void {
  database.prepare('UPDATE menu_items SET is_removed = 1 WHERE menu_item_id = ?').run(menuItemId);
}

export function saveMenuPicture(database: SqliteDatabase, pictureId: string, image: Uint8Array, addedAt: string): void {
  database
    .prepare('INSERT INTO menu_pictures (picture_id, image, added_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING')
    .run(pictureId, image, addedAt);
}

export function readMenuPicture(database: SqliteDatabase, pictureId: string): Uint8Array | undefined {
  const row = database.prepare('SELECT image FROM menu_pictures WHERE picture_id = ?').get(pictureId);
  return (row as { image: Uint8Array } | undefined)?.image;
}
