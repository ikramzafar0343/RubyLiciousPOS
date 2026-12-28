import type { StockItemSavedPayload, StockMovedPayload } from '@ruby/contracts';
import { withFreeName } from './menu.ts';
import type { Author } from './trySave.ts';

const longestName = 40;

/** The name, unit and warning of an item. Its amount changes only with movements. */
export async function saveStockItem(author: Author, item: StockItemSavedPayload): Promise<string | null> {
  const { client, restaurantId, entry } = author;
  const found = await client.query<{ version: number; changed_on: string }>(
    'SELECT version, changed_on FROM stock_items WHERE stock_item_id = $1 FOR UPDATE',
    [entry.recordId],
  );
  const [saved] = found.rows;
  if (saved && saved.version > item.seenVersion && saved.changed_on !== entry.deviceId) return 'changedElsewhere';
  return withFreeName(author, item.name, longestName, async (name) => {
    await client.query(
      `INSERT INTO stock_items (restaurant_id, stock_item_id, name, unit, reorder_below, is_removed, changed_on)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (restaurant_id, stock_item_id) DO UPDATE SET
         name = excluded.name, unit = excluded.unit, reorder_below = excluded.reorder_below,
         is_removed = excluded.is_removed, version = stock_items.version + 1, changed_on = excluded.changed_on`,
      [restaurantId, entry.recordId, name, item.unit, item.reorderBelow, item.isRemoved, entry.deviceId],
    );
    return null;
  });
}

/** Every movement counts, also when the amount goes below zero (docs/rules/07). */
export async function saveStockMovement(
  { client, restaurantId, entry }: Author,
  movement: StockMovedPayload,
): Promise<string | null> {
  await client.query(
    `INSERT INTO stock_movements (restaurant_id, movement_id, mutation_id, stock_item_id, change_amount, approval_id,
                                  staff_id, moved_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [
      restaurantId,
      movement.movementId,
      entry.mutationId,
      entry.recordId,
      movement.changeAmount,
      movement.approval?.approvalId ?? null,
      entry.staffId,
      entry.occurredAt,
    ],
  );
  return null;
}
