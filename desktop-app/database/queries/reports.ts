import type { Paisa } from '@ruby/business-rules';
import type { OrderType } from '@ruby/contracts';
import type { SqliteDatabase } from '../connection/sqliteDatabase.ts';

/** Cash received less cash given back between two instants, for each order type that had any. */
export function readCashByType(
  database: SqliteDatabase,
  start: string,
  end: string,
): Array<{ readonly orderType: OrderType; readonly cashPaisa: Paisa }> {
  return database
    .prepare(
      `SELECT order_type AS orderType, sum(amount) AS cashPaisa FROM (
         SELECT order_id, amount_paisa AS amount FROM payments
         WHERE taken_at >= ? AND taken_at < ? AND method = 'cash'
         UNION ALL
         SELECT order_id, -amount_paisa FROM refunds WHERE given_at >= ? AND given_at < ?
       ) AS money JOIN orders ON orders.order_id = money.order_id
       GROUP BY order_type LIMIT 3`,
    )
    .all(start, end, start, end) as Array<{ orderType: OrderType; cashPaisa: Paisa }>;
}

export interface OrderedItem {
  readonly name: string;
  readonly picture: string | null;
  readonly quantity: number;
}

/** What customers ordered most between two business dates. Cancelled and deleted orders do not count. */
export function readMostOrdered(database: SqliteDatabase, from: string, to: string, limit: number): OrderedItem[] {
  return database
    .prepare(
      `SELECT item_name AS name, picture, sum(quantity) AS quantity
       FROM orders JOIN order_lines ON order_lines.order_id = orders.order_id
       LEFT JOIN menu_items ON menu_items.menu_item_id = order_lines.menu_item_id
       WHERE business_date BETWEEN ? AND ? AND stage <> 'cancelled' AND is_hidden = 0
       GROUP BY item_name ORDER BY quantity DESC, item_name LIMIT ?`,
    )
    .all(from, to, limit) as OrderedItem[];
}

export interface ActivityRow {
  readonly activityId: string;
  readonly action: string;
  readonly detail: string | null;
  readonly staffName: string;
  readonly happenedAt: string;
}

/** The newest activity, one page at a time. `after` is the last row of the page before. */
export function readActivity(
  database: SqliteDatabase,
  after: Pick<ActivityRow, 'activityId' | 'happenedAt'> | null,
  limit: number,
): ActivityRow[] {
  return database
    .prepare(
      `SELECT activity_id AS activityId, action, detail, name AS staffName, happened_at AS happenedAt
       FROM activity_log JOIN staff ON staff.staff_id = activity_log.staff_id
       WHERE (happened_at, activity_id) < (?, ?)
       ORDER BY happened_at DESC, activity_id DESC LIMIT ?`,
    )
    .all(after?.happenedAt ?? '9999', after?.activityId ?? '', limit) as ActivityRow[];
}
