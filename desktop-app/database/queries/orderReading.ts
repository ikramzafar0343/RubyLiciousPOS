import type { OrderStage, Paisa } from '@ruby/business-rules';
import type { OrderLinePayload, OrderType } from '@ruby/contracts';
import type { SqliteDatabase, SqliteValue } from '../connection/sqliteDatabase.ts';

export interface OrderView {
  readonly orderId: string;
  readonly orderNumber: string;
  readonly businessDate: string;
  readonly createdAt: string;
  readonly orderType: OrderType;
  readonly stage: OrderStage;
  readonly tableName: string | null;
  readonly customerName: string | null;
  readonly customerPhone: string | null;
  readonly deliveryAddress: string | null;
  readonly discountPaisa: Paisa;
  readonly chargesPaisa: Paisa;
  readonly taxPaisa: Paisa;
  readonly totalPaisa: Paisa;
  /** Money received less money given back. */
  readonly keptPaisa: Paisa;
  readonly refundedPaisa: Paisa;
  readonly version: number;
  readonly editedAt: string | null;
  /** False for an order made on another device. Without internet only that device may edit it (SYN-16). */
  readonly isFromHere: boolean;
  /** True until the cloud has confirmed that it has this order. */
  readonly isWaitingToSync: boolean;
  /** Why a person must look at this order, or null. */
  readonly reviewReason: string | null;
  readonly cloudVersion: number;
  readonly lines: readonly OrderLinePayload[];
}

interface OrderRow extends Omit<OrderView, 'isFromHere' | 'isWaitingToSync' | 'lines'> {
  readonly isFromHere: number;
  readonly isWaitingToSync: number;
  readonly lines: string;
}

/** The cloud did not take a change of this PC, and nobody looked at it yet. */
const refusedReason = `(SELECT o.review_reason FROM sync_outbox o WHERE o.cloud_outcome = 'needsReview'
  AND o.looked_at IS NULL AND o.record_id = orders.order_id ORDER BY o.sequence LIMIT 1)`;

const orderColumns = `orders.order_id AS orderId, order_number AS orderNumber, business_date AS businessDate,
  created_at AS createdAt, order_type AS orderType, stage, table_name AS tableName, customer_name AS customerName,
  customer_phone AS customerPhone, delivery_address AS deliveryAddress, orders.discount_paisa AS discountPaisa,
  charges_paisa AS chargesPaisa, tax_paisa AS taxPaisa, total_paisa AS totalPaisa,
  paid_paisa - refunded_paisa AS keptPaisa, refunded_paisa AS refundedPaisa, version, edited_at AS editedAt,
  cloud_version AS cloudVersion, coalesce(orders.review_reason, ${refusedReason}) AS reviewReason,
  source_device_id IS NULL AS isFromHere,
  EXISTS (SELECT 1 FROM sync_outbox WHERE confirmed_at IS NULL AND record_id = orders.order_id) AS isWaitingToSync,
  (SELECT json_group_array(json_object('lineId', line_id, 'menuItemId', menu_item_id, 'itemName', item_name,
      'sizeName', size_name, 'unitPricePaisa', unit_price_paisa, 'quantity', quantity,
      'discountPaisa', discount_paisa, 'note', note) ORDER BY position)
   FROM order_lines WHERE order_lines.order_id = orders.order_id) AS lines`;
const orderTables = 'orders JOIN order_money ON order_money.order_id = orders.order_id';

function toOrder(row: unknown): OrderView {
  const { isFromHere, isWaitingToSync, lines, ...order } = row as OrderRow;
  return {
    ...order,
    isFromHere: isFromHere === 1,
    isWaitingToSync: isWaitingToSync === 1,
    lines: JSON.parse(lines) as OrderLinePayload[],
  };
}

export function findOrder(database: SqliteDatabase, orderId: string): OrderView | undefined {
  const row = database
    .prepare(`SELECT ${orderColumns} FROM ${orderTables} WHERE orders.order_id = ? AND is_hidden = 0`)
    .get(orderId);
  return row === undefined ? undefined : toOrder(row);
}

/** Every open order of any day, oldest first, so an order from last night is never forgotten. */
export function readOpenOrders(database: SqliteDatabase, limit: number): OrderView[] {
  return database
    .prepare(
      `SELECT ${orderColumns} FROM ${orderTables}
       WHERE stage IN ('held', 'kitchen', 'ready') AND is_hidden = 0 ORDER BY created_at, orders.order_id LIMIT ?`,
    )
    .all(limit)
    .map(toOrder);
}

/** The newest finished and cancelled orders of one business day. */
export function readFinishedOrders(database: SqliteDatabase, date: string, limit: number): OrderView[] {
  return database
    .prepare(
      `SELECT ${orderColumns} FROM ${orderTables}
       WHERE business_date = ? AND stage IN ('completed', 'cancelled') AND is_hidden = 0
       ORDER BY created_at DESC, orders.order_id DESC LIMIT ?`,
    )
    .all(date, limit)
    .map(toOrder);
}

export interface StageCount {
  readonly stage: OrderStage;
  readonly isPaid: boolean;
  readonly orders: number;
  readonly totalPaisa: Paisa;
  readonly keptPaisa: Paisa;
}

/** True counts and sums, also when a list shows only the newest orders. */
export function countOrders(database: SqliteDatabase, date: string): StageCount[] {
  const rows = database
    .prepare(
      `SELECT stage, paid_paisa - refunded_paisa >= total_paisa AS isPaid, count(*) AS orders,
              sum(total_paisa) AS totalPaisa, sum(paid_paisa - refunded_paisa) AS keptPaisa
       FROM ${orderTables}
       WHERE is_hidden = 0 AND (business_date = ? OR stage IN ('held', 'kitchen', 'ready'))
       GROUP BY stage, isPaid LIMIT 20`,
    )
    .all(date) as Array<Omit<StageCount, 'isPaid'> & { isPaid: number }>;
  return rows.map((row) => ({ ...row, isPaid: row.isPaid === 1 }));
}

/** Orders that a manager must look at, oldest first. */
export function readOrdersInReview(database: SqliteDatabase, limit: number): OrderView[] {
  return database
    .prepare(
      `SELECT ${orderColumns} FROM ${orderTables}
       WHERE is_hidden = 0 AND (orders.review_reason IS NOT NULL OR ${refusedReason} IS NOT NULL)
       ORDER BY created_at, orders.order_id LIMIT ?`,
    )
    .all(limit)
    .map(toOrder);
}

export function countOpenOrders(database: SqliteDatabase): number {
  const row = database
    .prepare("SELECT count(*) AS total FROM orders WHERE stage IN ('held', 'kitchen', 'ready') AND is_hidden = 0")
    .get();
  return (row as { total: number }).total;
}

export interface OrderPlace {
  readonly businessDate: string;
  readonly createdAt: string;
  readonly orderId: string;
}

export interface OrderSearch {
  /** Part of an order number, a phone or a dish name. Empty finds every order. */
  readonly text: string;
  readonly payment: 'all' | 'paid' | 'unpaid';
  /** The last order of the page before, or null for the newest orders. */
  readonly after: OrderPlace | null;
  readonly limit: number;
}

/** Orders of all days, newest first, one page at a time. */
export function searchOrders(database: SqliteDatabase, search: OrderSearch): OrderView[] {
  const conditions = ['is_hidden = 0'];
  const values: SqliteValue[] = [];
  if (search.payment !== 'all') {
    conditions.push(
      `stage <> 'cancelled' AND paid_paisa - refunded_paisa ${search.payment === 'paid' ? '>=' : '<'} total_paisa`,
    );
  }
  if (search.text !== '') {
    conditions.push(`(order_number LIKE ? ESCAPE '\\' OR customer_phone LIKE ? ESCAPE '\\' OR EXISTS (
      SELECT 1 FROM order_lines WHERE order_lines.order_id = orders.order_id AND item_name LIKE ? ESCAPE '\\'))`);
    const pattern = `%${search.text.replace(/[\\%_]/g, '\\$&')}%`;
    values.push(pattern, pattern, pattern);
  }
  if (search.after) {
    conditions.push('(business_date, created_at, orders.order_id) < (?, ?, ?)');
    values.push(search.after.businessDate, search.after.createdAt, search.after.orderId);
  }
  return database
    .prepare(
      `SELECT ${orderColumns} FROM ${orderTables} WHERE ${conditions.join(' AND ')}
       ORDER BY business_date DESC, created_at DESC, orders.order_id DESC LIMIT ?`,
    )
    .all(...values, search.limit)
    .map(toOrder);
}
