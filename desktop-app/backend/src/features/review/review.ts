import { checkPermission, RuleError } from '@ruby/business-rules';
import type { SyncEntryOf } from '@ruby/contracts';
import {
  findMenuItem,
  findStockItem,
  inTransaction,
  markLookedAt,
  readOrdersInReview,
  readRefusedEntries,
  type MenuItem,
  type OrderView,
  type SqliteDatabase,
  type Staff,
  type StockItem,
} from '@ruby/desktop-database';
import { deleteProduct, saveProduct } from '../menu/menu.ts';
import { logActivity } from '../staff/approval.ts';
import { deleteStock, saveStock } from '../stock/stock.ts';

/** Null stands for an item that was removed. */
interface Versions<Item> {
  readonly mine: Item | null;
  /** What is saved now, which another counter changed first. */
  readonly other: Item | null;
}

export type ReviewItem = { readonly mutationId: string; readonly occurredAt: string } & (
  | ({ readonly kind: 'menuItem' } & Versions<MenuItem>)
  | ({ readonly kind: 'stockItem' } & Versions<Omit<StockItem, 'amount'>>)
  /** Work that the cloud keeps but did not use. It can only be marked as seen. */
  | { readonly kind: 'refused'; readonly entryKind: string; readonly reason: string }
);

export interface ReviewList {
  readonly orders: readonly OrderView[];
  readonly items: readonly ReviewItem[];
}

const mostShown = 50;

/** Everything that a manager must look at. */
export function readReview(database: SqliteDatabase): ReviewList {
  return { orders: readOrdersInReview(database, mostShown), items: readItems(database).map(({ item }) => item) };
}

type MenuEdit = SyncEntryOf<'menuItemSaved'>;
type StockEdit = SyncEntryOf<'stockItemSaved'>;

function readItems(database: SqliteDatabase): Array<{ readonly recordId: string; readonly item: ReviewItem }> {
  return readRefusedEntries(database, mostShown).map(({ entry, reason }) => {
    const { recordId, mutationId, occurredAt } = entry;
    const about = { mutationId, occurredAt };
    if (reason === 'changedElsewhere' && entry.kind === 'menuItemSaved') {
      const other = findMenuItem(database, recordId) ?? null;
      return { recordId, item: { ...about, kind: 'menuItem', mine: menuItemOf(entry), other } };
    }
    if (reason === 'changedElsewhere' && entry.kind === 'stockItemSaved') {
      const other = findStockItem(database, recordId) ?? null;
      return { recordId, item: { ...about, kind: 'stockItem', mine: stockItemOf(entry), other } };
    }
    return { recordId, item: { ...about, kind: 'refused', entryKind: entry.kind, reason } };
  });
}

function menuItemOf({ recordId, payload }: MenuEdit): MenuItem | null {
  const { category, heading, name, picture, sizeSet, sauces, isOnSale, prices, isRemoved } = payload;
  return isRemoved
    ? null
    : { menuItemId: recordId, category, heading, name, picture, sizeSet, sauces, isOnSale, prices };
}

function stockItemOf({ recordId, payload }: StockEdit): Omit<StockItem, 'amount'> | null {
  const { name, unit, reorderBelow, isRemoved } = payload;
  return isRemoved ? null : { stockItemId: recordId, name, unit, reorderBelow };
}

/** Saves the refused edit again over the newer version, or keeps the version of the other counter. */
export function settleReview(
  database: SqliteDatabase,
  mutationId: string,
  isMineUsed: boolean,
  staff: Staff,
  now: Date,
): void {
  if (checkPermission(staff.role, 'manageMenu') !== 'allowed') {
    throw new RuleError('staffNotAllowed', 'Only a manager can do this');
  }
  const found = readItems(database).find(({ item }) => item.mutationId === mutationId);
  if (!found) return;
  // If the power goes between the two, the item is only shown once more.
  if (isMineUsed) saveMine(database, found, staff, now);
  inTransaction(database, () => {
    markLookedAt(database, found.recordId, now.toISOString());
    logActivity(database, staff, 'reviewSettled', found.recordId, isMineUsed ? 'used mine' : 'kept the other', now);
  });
}

function saveMine(
  database: SqliteDatabase,
  { recordId, item }: { readonly recordId: string; readonly item: ReviewItem },
  staff: Staff,
  now: Date,
): void {
  if (item.kind === 'refused') return;
  if (item.mine === null) {
    // Removed on both counters: there is nothing left to do.
    if (item.other === null) return;
    if (item.kind === 'menuItem') deleteProduct(database, recordId, staff, now);
    else deleteStock(database, recordId, { staff, manager: null }, now);
  } else if (item.kind === 'menuItem') {
    saveProduct(database, item.mine, staff, now);
  } else {
    // The counted amount is the sum of all movements, so this edit does not touch it.
    const amount = findStockItem(database, recordId)?.amount ?? 0;
    saveStock(database, { ...item.mine, amount }, { staff, manager: null }, now);
  }
}
