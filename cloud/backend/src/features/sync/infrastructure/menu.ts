import { numberedName, sizeNames, toPaisa } from '@ruby/business-rules';
import type { MenuItemSavedPayload, MenuPictureAddedPayload } from '@ruby/contracts';
import { trySave, type Author } from './trySave.ts';

const longestName = 60;
const mostCopies = 9;

/** The second of two edits made without seeing each other is refused (docs/rules/07). */
export async function saveMenuItem(author: Author, item: MenuItemSavedPayload): Promise<string | null> {
  if (item.prices.length !== sizeNames[item.sizeSet].length || item.prices.includes(toPaisa(0))) {
    return 'pricesInvalid';
  }
  const { client, entry } = author;
  const found = await client.query<{ version: number; changed_on: string }>(
    'SELECT version, changed_on FROM menu_items WHERE menu_item_id = $1 FOR UPDATE',
    [entry.recordId],
  );
  const [saved] = found.rows;
  if (saved && saved.version > item.seenVersion && saved.changed_on !== entry.deviceId) return 'changedElsewhere';
  const version = (saved?.version ?? 0) + 1;
  return withFreeName(author, item.name, longestName, async (name) => {
    await writeMenuItem(author, { ...item, name }, version);
    return null;
  });
}

async function writeMenuItem(author: Author, item: MenuItemSavedPayload, version: number): Promise<void> {
  const { client, restaurantId, entry } = author;
  const values = [
    restaurantId,
    entry.recordId,
    item.category,
    item.heading,
    item.name,
    item.picture,
    item.sizeSet,
    item.sauces,
    item.isOnSale,
    item.isRemoved,
    version,
    entry.deviceId,
  ];
  await client.query(
    version === 1
      ? `INSERT INTO menu_items (restaurant_id, menu_item_id, category, heading, name, picture, size_set, sauces,
                                 is_on_sale, is_removed, version, changed_on)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`
      : `UPDATE menu_items SET category = $3, heading = $4, name = $5, picture = $6, size_set = $7, sauces = $8,
                               is_on_sale = $9, is_removed = $10, version = $11, changed_on = $12
         WHERE restaurant_id = $1 AND menu_item_id = $2`,
    values,
  );
  await client.query(
    `INSERT INTO menu_prices (restaurant_id, menu_item_id, version, size_index, price_paisa)
     SELECT $1, $2, $3, p.place - 1, p.price FROM unnest($4::bigint[]) WITH ORDINALITY AS p (price, place)`,
    [restaurantId, entry.recordId, version, item.prices],
  );
}

/** Two devices can add the same name while offline. Both items are kept, the second as "Name (2)". */
export async function withFreeName(
  { client }: Author,
  name: string,
  maxLength: number,
  save: (name: string) => Promise<null>,
): Promise<string | null> {
  let reason: string | null = 'nameUsed';
  for (let copy = 1; copy <= mostCopies && reason === 'nameUsed'; copy += 1) {
    reason = await trySave(client, () => save(numberedName(name, copy, maxLength)));
  }
  return reason;
}

export async function saveMenuPicture(author: Author, { image }: MenuPictureAddedPayload): Promise<string | null> {
  const { client, restaurantId, entry } = author;
  const bytes = Buffer.from(image, 'base64');
  if (bytes.toString('latin1', 0, 4) !== 'RIFF' || bytes.toString('latin1', 8, 12) !== 'WEBP') return 'pictureInvalid';
  await client.query(
    'INSERT INTO menu_pictures (restaurant_id, picture_id, image, added_by, added_at) VALUES ($1, $2, $3, $4, $5)',
    [restaurantId, entry.recordId, bytes, entry.staffId, entry.occurredAt],
  );
  return null;
}
