import { toPaisa, type Paisa } from '@ruby/business-rules';
import type { OrderView } from '@ruby/orders';
import type { OrderRecord } from '../connection/records.ts';
import { withoutFields, type Transaction } from '../connection/transaction.ts';
import { moneyTimesOf } from './moneyTimes.ts';

const isOpen = ({ stage }: OrderRecord): boolean => stage !== 'completed' && stage !== 'cancelled';
const sum = (amounts: ReadonlyArray<{ readonly amountPaisa: Paisa }>): number =>
  amounts.reduce((total, { amountPaisa }) => total + amountPaisa, 0);

/** Saves the order with the extra fields that its indexes need. */
export async function putOrder(tables: Transaction, order: OrderRecord): Promise<void> {
  const shiftIds = [...order.payments, ...order.refunds].flatMap(({ shiftId }) => shiftId ?? []);
  const indexed = {
    ...withoutFields(order, ['openSince', 'inReview']),
    shiftIds: [...new Set(shiftIds)],
    moneyTimes: moneyTimesOf(order),
    ...(isOpen(order) && !order.isHidden ? { openSince: order.createdAt } : {}),
    ...(order.reviewReason !== null && !order.isHidden ? { inReview: order.createdAt } : {}),
  };
  await tables.put('orders', indexed);
}

/** What the outbox knows about orders, read once for a whole list. */
interface OutboxFacts {
  readonly waiting: ReadonlySet<string>;
  /** Why the cloud did not take a change of this phone, while nobody has looked at it. */
  readonly refused: ReadonlyMap<string, string>;
}

async function readOutboxFacts(tables: Transaction, orderId: string | null): Promise<OutboxFacts> {
  const waiting = await tables.find('outbox', 'waitingRecord', orderId);
  const unseen = await tables.find('outbox', 'unseenRecord', orderId);
  const refused = new Map<string, string>();
  for (const { recordId, reviewReason } of unseen) {
    if (reviewReason !== null && !refused.has(recordId)) refused.set(recordId, reviewReason);
  }
  return { waiting: new Set(waiting.map(({ recordId }) => recordId)), refused };
}

function toView(order: OrderRecord, { waiting, refused }: OutboxFacts): OrderView {
  const refundedPaisa = toPaisa(sum(order.refunds));
  return {
    orderId: order.orderId,
    orderNumber: order.orderNumber,
    businessDate: order.businessDate,
    createdAt: order.createdAt,
    orderType: order.orderType,
    stage: order.stage,
    tableName: order.tableName,
    customerName: order.customerName,
    customerPhone: order.customerPhone,
    deliveryAddress: order.deliveryAddress,
    discountPaisa: order.totals.discountPaisa,
    chargesPaisa: order.totals.chargesPaisa,
    taxPaisa: order.totals.taxPaisa,
    totalPaisa: order.totals.totalPaisa,
    keptPaisa: toPaisa(sum(order.payments) - refundedPaisa),
    refundedPaisa,
    version: order.version,
    editedAt: order.editedAt,
    isFromHere: order.sourceDeviceId === null,
    isWaitingToSync: waiting.has(order.orderId),
    reviewReason: order.reviewReason ?? refused.get(order.orderId) ?? null,
    cloudVersion: order.cloudVersion,
    lines: order.lines,
  };
}

export async function findOrder(tables: Transaction, orderId: string): Promise<OrderView | undefined> {
  const order = await tables.get('orders', orderId);
  return !order || order.isHidden ? undefined : toView(order, await readOutboxFacts(tables, orderId));
}

export interface OrderLists {
  /** Every open order of any day, oldest first, so an order from last night is never forgotten. */
  readonly open: readonly OrderView[];
  /** The newest finished and cancelled orders of one business day. */
  readonly finished: readonly OrderView[];
}

export async function readOrderLists(tables: Transaction, date: string): Promise<OrderLists> {
  const facts = await readOutboxFacts(tables, null);
  const open = await tables.find('orders', 'openSince', null);
  const day = await tables.find('orders', 'businessDate', date);
  const finished = day.filter((order) => !isOpen(order) && !order.isHidden);
  finished.sort((left, right) => (left.createdAt < right.createdAt ? 1 : -1));
  return { open: open.map((order) => toView(order, facts)), finished: finished.map((order) => toView(order, facts)) };
}

export const countOpenOrders = (tables: Transaction): Promise<number> => tables.count('orders', 'openSince');

/** Orders that a manager must look at, oldest first. */
export async function readOrdersInReview(tables: Transaction): Promise<OrderView[]> {
  const facts = await readOutboxFacts(tables, null);
  const orders = new Map((await tables.find('orders', 'inReview', null)).map((order) => [order.orderId, order]));
  for (const orderId of facts.refused.keys()) {
    const order = await tables.get('orders', orderId);
    if (order && !order.isHidden) orders.set(orderId, order);
  }
  return [...orders.values()]
    .toSorted((left, right) => (left.createdAt < right.createdAt ? -1 : 1))
    .map((order) => toView(order, facts));
}
