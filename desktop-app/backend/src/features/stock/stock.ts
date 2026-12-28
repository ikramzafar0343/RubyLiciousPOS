import { createUuidV7, formatStockAmount, RuleError } from '@ruby/business-rules';
import {
  findStockItem,
  insertStockMovement,
  inTransaction,
  isNameUsed,
  maximumStockItems,
  readStock,
  readStockVersion,
  removeStockItem,
  saveStockItem,
  type SqliteDatabase,
  type StockItem,
} from '@ruby/desktop-database';
import { addToOutbox, approvalFor } from '../outbox/addToOutbox.ts';
import { authorise, logActivity, type Actor } from '../staff/approval.ts';

/** `amount` is what was counted now. The difference is saved as a movement. */
export function saveStock(database: SqliteDatabase, form: StockItem, actor: Actor, now: Date): void {
  inTransaction(database, () => {
    const saved = findStockItem(database, form.stockItemId);
    if (!saved && readStock(database).length >= maximumStockItems) {
      throw new RuleError('stockListFull', `The stock list can have at most ${maximumStockItems} items`);
    }
    if (isNameUsed(database, 'stock_items', form.name, form.stockItemId)) {
      throw new RuleError('nameUsed', 'Another stock item already has this name');
    }
    const detail = `${form.name}, ${formatStockAmount(form.amount)} ${form.unit}`;
    const approvalId = approve(database, actor, form.stockItemId, detail, now);
    saveStockItem(database, form);
    const areDetailsChanged =
      saved?.name !== form.name || saved.unit !== form.unit || saved.reorderBelow !== form.reorderBelow;
    if (areDetailsChanged) sendItem(database, form, false, { actor, approvalId, now });
    const changeAmount = form.amount - (saved?.amount ?? 0);
    if (changeAmount !== 0) {
      const { stockItemId } = form;
      saveMovement(database, { movementId: createUuidV7(now), stockItemId, changeAmount }, { actor, approvalId, now });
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
    // Two counters can bring an amount below zero. Adding must always work then.
    if (amount < 0 && move.changeAmount < 0) throw new RuleError('stockTooLow', 'There is not that much in stock');
    const detail = `${item.name}, now ${formatStockAmount(amount)} ${item.unit}`;
    const approvalId = approve(database, actor, item.stockItemId, detail, now);
    const isNew = saveMovement(database, move, { actor, approvalId, now });
    if (isNew) logActivity(database, actor.staff, 'stockMoved', item.stockItemId, detail, now);
  });
}

export function deleteStock(database: SqliteDatabase, stockItemId: string, actor: Actor, now: Date): void {
  inTransaction(database, () => {
    const item = requireItem(database, stockItemId);
    const approvalId = approve(database, actor, stockItemId, item.name, now);
    removeStockItem(database, stockItemId);
    sendItem(database, item, true, { actor, approvalId, now });
    logActivity(database, actor.staff, 'stockRemoved', stockItemId, item.name, now);
  });
}

interface Approved {
  readonly actor: Actor;
  readonly approvalId: string | null;
  readonly now: Date;
}

function sendItem(
  database: SqliteDatabase,
  { stockItemId, name, unit, reorderBelow }: StockItem,
  isRemoved: boolean,
  { actor, approvalId, now }: Approved,
): void {
  const payload = {
    seenVersion: readStockVersion(database, stockItemId),
    name,
    unit,
    reorderBelow,
    isRemoved,
    approval: approvalFor(approvalId, actor.manager),
  };
  const { staffId } = actor.staff;
  addToOutbox(database, { kind: 'stockItemSaved', recordId: stockItemId, staffId, payload }, now);
}

/** Returns false when this movement was saved before. */
function saveMovement(database: SqliteDatabase, move: StockMove, { actor, approvalId, now }: Approved): boolean {
  const { staffId } = actor.staff;
  const isNew = insertStockMovement(database, { ...move, staffId, approvalId, movedAt: now.toISOString() });
  if (!isNew) return false;
  const { movementId, stockItemId: recordId, changeAmount } = move;
  const payload = { movementId, changeAmount, approval: approvalFor(approvalId, actor.manager) };
  addToOutbox(database, { kind: 'stockMoved', recordId, staffId, payload }, now);
  return true;
}

function requireItem(database: SqliteDatabase, stockItemId: string): StockItem {
  const item = findStockItem(database, stockItemId);
  if (!item) throw new RuleError('stockItemNotFound', 'This stock item is not here any more');
  return item;
}

const approve = (database: SqliteDatabase, actor: Actor, recordId: string, detail: string, now: Date): string | null =>
  authorise(database, actor, { action: 'changeStock', recordId, reason: null, detail }, now);
