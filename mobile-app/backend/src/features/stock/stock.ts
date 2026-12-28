import { createUuidV7, formatStockAmount, RuleError } from '@ruby/business-rules';
import {
  findStockItem,
  insertStockMovement,
  isNameUsed,
  maximumStockItems,
  readStock,
  saveStockItem,
  write,
  type StockItem,
  type Transaction,
} from '@ruby/mobile-database';
import type { StockMove } from '../../bridge/index.ts';
import { addToOutbox, approvalFor } from '../outbox/addToOutbox.ts';
import { authorise, logActivity, type Actor } from '../staff/approval.ts';

/** `amount` is what was counted now. The difference is saved as a movement (SYN-03). */
export const saveStock = (database: IDBDatabase, form: StockItem, actor: Actor, now: Date): Promise<void> =>
  write(database, async (tables) => {
    const { stockItemId, name, unit, reorderBelow } = form;
    const saved = await findStockItem(tables, stockItemId);
    if (!saved && (await readStock(tables)).length >= maximumStockItems) {
      throw new RuleError('stockListFull', `The stock list can have at most ${maximumStockItems} items`);
    }
    if (await isNameUsed(tables, 'stockItems', name, stockItemId)) {
      throw new RuleError('nameUsed', 'Another stock item already has this name');
    }
    const detail = `${name}, ${formatStockAmount(form.amount)} ${unit}`;
    const approved = { actor, approvalId: await approve(tables, actor, stockItemId, detail, now), now };
    const areDetailsChanged = saved?.name !== name || saved.unit !== unit || saved.reorderBelow !== reorderBelow;
    if (areDetailsChanged) await saveItem(tables, form, false, approved);
    // An item that comes back still has its old movements.
    const before = (await tables.get('stockItems', stockItemId))?.amount ?? 0;
    const changeAmount = form.amount - before;
    if (changeAmount !== 0) {
      await saveMovement(tables, { movementId: createUuidV7(now), stockItemId, changeAmount }, approved);
    }
    await logActivity(tables, actor.staff, saved ? 'stockEdited' : 'stockAdded', stockItemId, detail, now);
  });

export const moveStock = (database: IDBDatabase, move: StockMove, actor: Actor, now: Date): Promise<void> =>
  write(database, async (tables) => {
    const item = await requireItem(tables, move.stockItemId);
    // The same tap again changes nothing, also when the amount would now be too low.
    if (await tables.get('stockMovements', move.movementId)) return;
    const amount = item.amount + move.changeAmount;
    // Two devices can bring an amount below zero. Adding must always work then.
    if (amount < 0 && move.changeAmount < 0) throw new RuleError('stockTooLow', 'There is not that much in stock');
    const detail = `${item.name}, now ${formatStockAmount(amount)} ${item.unit}`;
    const approvalId = await approve(tables, actor, item.stockItemId, detail, now);
    await saveMovement(tables, move, { actor, approvalId, now });
    await logActivity(tables, actor.staff, 'stockMoved', item.stockItemId, detail, now);
  });

export const deleteStock = (database: IDBDatabase, stockItemId: string, actor: Actor, now: Date): Promise<void> =>
  write(database, async (tables) => {
    const item = await requireItem(tables, stockItemId);
    const approvalId = await approve(tables, actor, stockItemId, item.name, now);
    await saveItem(tables, item, true, { actor, approvalId, now });
    await logActivity(tables, actor.staff, 'stockRemoved', stockItemId, item.name, now);
  });

interface Approved {
  readonly actor: Actor;
  readonly approvalId: string | null;
  readonly now: Date;
}

async function saveItem(
  tables: Transaction,
  item: StockItem,
  isRemoved: boolean,
  { actor, approvalId, now }: Approved,
): Promise<void> {
  const seenVersion = await saveStockItem(tables, item, isRemoved);
  const { stockItemId: recordId, name, unit, reorderBelow } = item;
  const approval = approvalFor(approvalId, actor.manager);
  const payload = { seenVersion, name, unit, reorderBelow, isRemoved, approval };
  await addToOutbox(tables, { kind: 'stockItemSaved', recordId, staffId: actor.staff.staffId, payload }, now);
}

async function saveMovement(tables: Transaction, move: StockMove, { actor, approvalId, now }: Approved): Promise<void> {
  const { movementId, stockItemId, changeAmount } = move;
  const { staffId } = actor.staff;
  const movedAt = now.toISOString();
  await insertStockMovement(tables, { movementId, stockItemId, changeAmount, staffId, approvalId, movedAt });
  const payload = { movementId, changeAmount, approval: approvalFor(approvalId, actor.manager) };
  await addToOutbox(tables, { kind: 'stockMoved', recordId: stockItemId, staffId, payload }, now);
}

async function requireItem(tables: Transaction, stockItemId: string): Promise<StockItem> {
  const item = await findStockItem(tables, stockItemId);
  if (!item) throw new RuleError('stockItemNotFound', 'This stock item is not here any more');
  return item;
}

const approve = (tables: Transaction, actor: Actor, recordId: string, detail: string, now: Date) =>
  authorise(tables, actor, { action: 'changeStock', recordId, reason: null, detail }, now);
