import type { Paisa } from '@ruby/business-rules';
import type { StageCount } from '@ruby/orders';
import type { ActivityRecord, OrderRecord } from '../connection/records.ts';
import type { Transaction } from '../connection/transaction.ts';

export interface CashFact {
  readonly at: string;
  readonly orderType: OrderRecord['orderType'];
  /** Below zero for money that was given back. */
  readonly amountPaisa: number;
}

/** All cash taken and given back between two instants, one by one. */
export async function readCash(tables: Transaction, start: string, end: string): Promise<CashFact[]> {
  const isInside = (at: string): boolean => at >= start && at < end;
  const found = await tables.find('orders', 'moneyTimes', IDBKeyRange.bound(start, end, false, true));
  // An order with two payments is found twice.
  const orders = new Map(found.map((order) => [order.orderId, order]));
  return [...orders.values()].flatMap(({ orderType, payments, refunds }) => [
    ...payments
      .filter(({ method, takenAt }) => method === 'cash' && isInside(takenAt))
      .map(({ takenAt, amountPaisa }) => ({ at: takenAt, orderType, amountPaisa })),
    ...refunds
      .filter(({ givenAt }) => isInside(givenAt))
      .map(({ givenAt, amountPaisa }) => ({ at: givenAt, orderType, amountPaisa: 0 - amountPaisa })),
  ]);
}

export interface OrderedItem {
  readonly name: string;
  readonly picture: string | null;
  readonly quantity: number;
}

/** What customers ordered most between two business dates. Cancelled and deleted orders do not count. */
export async function readMostOrdered(
  tables: Transaction,
  from: string,
  to: string,
  limit: number,
): Promise<OrderedItem[]> {
  const orders = await tables.find('orders', 'businessDate', IDBKeyRange.bound(from, to));
  const items = new Map<string, { quantity: number; menuItemId: string | null }>();
  for (const { lines, stage, isHidden } of orders) {
    if (stage === 'cancelled' || isHidden) continue;
    for (const { itemName, menuItemId, quantity } of lines) {
      const before = items.get(itemName)?.quantity ?? 0;
      items.set(itemName, { quantity: before + quantity, menuItemId });
    }
  }
  const most = [...items]
    .toSorted(([leftName, left], [rightName, right]) => {
      return right.quantity - left.quantity || leftName.localeCompare(rightName);
    })
    .slice(0, limit);
  const rows: OrderedItem[] = [];
  for (const [name, { quantity, menuItemId }] of most) {
    const item = menuItemId === null ? undefined : await tables.get('menuItems', menuItemId);
    rows.push({ name, picture: item?.picture ?? null, quantity });
  }
  return rows;
}

const sum = (amounts: ReadonlyArray<{ readonly amountPaisa: Paisa }>): number =>
  amounts.reduce((total, { amountPaisa }) => total + amountPaisa, 0);

/** The orders of one business date and every open order, counted by stage and by paid or not. */
export async function countOrders(tables: Transaction, date: string): Promise<StageCount[]> {
  const found = [
    ...(await tables.find('orders', 'businessDate', date)),
    ...(await tables.find('orders', 'openSince', null)),
  ];
  const orders = new Map(found.map((order) => [order.orderId, order]));
  const counts = new Map<string, StageCount>();
  for (const { stage, isHidden, totals, payments, refunds } of orders.values()) {
    if (isHidden) continue;
    const kept = sum(payments) - sum(refunds);
    const isPaid = kept >= totals.totalPaisa;
    const key = `${stage} ${String(isPaid)}`;
    const before = counts.get(key);
    counts.set(key, {
      stage,
      isPaid,
      orders: (before?.orders ?? 0) + 1,
      totalPaisa: ((before?.totalPaisa ?? 0) + totals.totalPaisa) as Paisa,
      keptPaisa: ((before?.keptPaisa ?? 0) + kept) as Paisa,
    });
  }
  return [...counts.values()];
}

export interface ActivityRow {
  readonly activityId: string;
  readonly action: string;
  readonly detail: string;
  readonly staffName: string;
  readonly happenedAt: string;
}
export type ActivityPlace = Pick<ActivityRow, 'activityId' | 'happenedAt'>;

/** The newest activity, one page at a time. `after` is the last row of the page before. */
export async function readActivity(
  tables: Transaction,
  after: ActivityPlace | null,
  limit: number,
): Promise<ActivityRow[]> {
  const found = after
    ? await readOlder(tables, after, limit)
    : await tables.findLast('activity', 'happenedAt', null, limit);
  const rows: ActivityRow[] = [];
  for (const { activityId, action, detail, staffId, happenedAt } of found) {
    const staffName = (await tables.get('staff', staffId))?.name ?? '';
    rows.push({ activityId, action, detail, staffName, happenedAt });
  }
  return rows;
}

/** Several rows can have the same instant. Inside one instant the index goes by the ID of the row. */
async function readOlder(tables: Transaction, after: ActivityPlace, limit: number): Promise<ActivityRecord[]> {
  const { happenedAt, activityId } = after;
  const sameInstant = await tables.find('activity', 'happenedAt', happenedAt);
  const rest = sameInstant.filter((row) => row.activityId < activityId).toReversed();
  if (rest.length >= limit) return rest.slice(0, limit);
  const older = IDBKeyRange.upperBound(happenedAt, true);
  return [...rest, ...(await tables.findLast('activity', 'happenedAt', older, limit - rest.length))];
}
