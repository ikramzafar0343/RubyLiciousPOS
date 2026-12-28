import type { SqliteDatabase } from '../connection/sqliteDatabase.ts';

export interface StockItem {
  readonly stockItemId: string;
  readonly name: string;
  readonly unit: string;
  /** Whole thousandths of the unit. */
  readonly reorderBelow: number;
  readonly amount: number;
}

export const maximumStockItems = 200;

const stockColumns = `stock_item_id AS stockItemId, name, unit, reorder_below AS reorderBelow,
  (SELECT coalesce(sum(change_amount), 0) FROM stock_movements
   WHERE stock_movements.stock_item_id = stock_items.stock_item_id) AS amount`;

export function readStock(database: SqliteDatabase): StockItem[] {
  return database
    .prepare(
      `SELECT ${stockColumns} FROM stock_items WHERE is_removed = 0
       ORDER BY name COLLATE NOCASE, stock_item_id LIMIT ${maximumStockItems}`,
    )
    .all() as StockItem[];
}

export function findStockItem(database: SqliteDatabase, stockItemId: string): StockItem | undefined {
  return database.prepare(`SELECT ${stockColumns} FROM stock_items WHERE stock_item_id = ?`).get(stockItemId) as
    StockItem | undefined;
}

/** The cloud's version of an item that this PC last read. 0 when the cloud has not told about it. */
export function readStockVersion(database: SqliteDatabase, stockItemId: string): number {
  const row = database
    .prepare('SELECT cloud_version AS version FROM stock_items WHERE stock_item_id = ?')
    .get(stockItemId);
  return (row as { version: number } | undefined)?.version ?? 0;
}

export function saveStockItem(database: SqliteDatabase, item: Omit<StockItem, 'amount'>): void {
  writeStockItem(database, item, { isRemoved: false, cloudVersion: readStockVersion(database, item.stockItemId) });
}

export function writeStockItem(
  database: SqliteDatabase,
  item: Omit<StockItem, 'amount'>,
  state: { readonly isRemoved: boolean; readonly cloudVersion: number },
): void {
  database
    .prepare(
      `INSERT INTO stock_items (stock_item_id, name, unit, reorder_below, is_removed, cloud_version)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (stock_item_id) DO UPDATE SET
         name = excluded.name, unit = excluded.unit, reorder_below = excluded.reorder_below,
         is_removed = excluded.is_removed, cloud_version = excluded.cloud_version`,
    )
    .run(item.stockItemId, item.name, item.unit, item.reorderBelow, state.isRemoved ? 1 : 0, state.cloudVersion);
}

export function removeStockItem(database: SqliteDatabase, stockItemId: string): void {
  database.prepare('UPDATE stock_items SET is_removed = 1 WHERE stock_item_id = ?').run(stockItemId);
}

export interface NewStockMovement {
  readonly movementId: string;
  readonly stockItemId: string;
  readonly changeAmount: number;
  readonly staffId: string;
  readonly approvalId: string | null;
  readonly movedAt: string;
}

/** Returns false when this exact movement was already saved, for example after a second tap. */
export function insertStockMovement(database: SqliteDatabase, movement: NewStockMovement): boolean {
  const row = database
    .prepare(
      `INSERT INTO stock_movements (movement_id, stock_item_id, change_amount, staff_id, approval_id, moved_at)
       VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (movement_id) DO NOTHING RETURNING movement_id`,
    )
    .get(
      movement.movementId,
      movement.stockItemId,
      movement.changeAmount,
      movement.staffId,
      movement.approvalId,
      movement.movedAt,
    );
  return row !== undefined;
}
