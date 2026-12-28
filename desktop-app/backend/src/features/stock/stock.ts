import { createUuidV7, formatStockAmount, RuleError } from '@ruby/business-rules';
import {
  findStockItem,
  insertStockMovement,
  inTransaction,
  isStockNameUsed,
  maximumStockItems,
  readStock,
  removeStockItem,
  saveStockItem,
  type SqliteDatabase,
  type StockItem,
} from '@ruby/desktop-database';
import { authorise, logActivity, type Actor } from '../staff/approval.ts';

/** `amount` is what was counted now. The difference is saved as a movement. */
export function saveStock(database: SqliteDatabase, form: StockItem, actor: Actor, now: Date): void {
  inTransaction(database, () => {
    const saved = findStockItem(database, form.stockItemId);
    if (!saved && readStock(database).length >= maximumStockItems) {
      throw new RuleError('stockListFull', `The stock list can have at most ${maximumStockItems} items`);
    }
    if (isStockNameUsed(database, form.name, form.stockItemId)) {
      throw new RuleError('nameUsed', 'Another stock item already has this name');
    }
    const detail = `${form.name}, ${formatStockAmount(form.amount)} ${form.unit}`;
    const approvalId = approve(database, actor, form.stockItemId, detail, now);
    saveStockItem(database, form);
    const changeAmount = form.amount - (saved?.amount ?? 0);
    if (changeAmount !== 0) {
      insertStockMovement(database, {
        movementId: createUuidV7(now),
        stockItemId: form.stockItemId,
        changeAmount,
        staffId: actor.staff.staffId,
        approvalId,
        movedAt: now.toISOString(),
      });
    }
    logActivity(database, actor.staff, saved ? 'stockEdited' : 'stockAdded', form.stockItemId, detail, now);
  });
}

export interface StockMove {
  readonly movementId: string;
  readonly stockItemId: string;
  readonly changeAmount: number;
}

export function moveStock(database: SqliteDatabase, move: StockMove, actor: Actor, now: Date): void {
  inTransaction(database, () => {
    const item = requireItem(database, move.stockItemId);
    const amount = item.amount + move.changeAmount;
    if (amount < 0) throw new RuleError('stockTooLow', 'There is not that much in stock');
    const detail = `${item.name}, now ${formatStockAmount(amount)} ${item.unit}`;
    const approvalId = approve(database, actor, item.stockItemId, detail, now);
    const isNew = insertStockMovement(database, {
      ...move,
      staffId: actor.staff.staffId,
      approvalId,
      movedAt: now.toISOString(),
    });
    if (isNew) logActivity(database, actor.staff, 'stockMoved', item.stockItemId, detail, now);
  });
}

export function deleteStock(database: SqliteDatabase, stockItemId: string, actor: Actor, now: Date): void {
  inTransaction(database, () => {
    const item = requireItem(database, stockItemId);
    approve(database, actor, stockItemId, item.name, now);
    removeStockItem(database, stockItemId);
    logActivity(database, actor.staff, 'stockRemoved', stockItemId, item.name, now);
  });
}

function requireItem(database: SqliteDatabase, stockItemId: string): StockItem {
  const item = findStockItem(database, stockItemId);
  if (!item) throw new RuleError('stockItemNotFound', 'This stock item is not here any more');
  return item;
}

const approve = (database: SqliteDatabase, actor: Actor, recordId: string, detail: string, now: Date): string | null =>
  authorise(database, actor, { action: 'changeStock', recordId, reason: null, detail }, now);
