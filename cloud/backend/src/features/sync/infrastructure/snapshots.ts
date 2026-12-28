import type { ChangesResponse, SyncChange } from '@ruby/contracts';
import type { PoolClient } from 'pg';
import { toSafeNumber } from '../../../platform/database.ts';

type Snapshots = Pick<ChangesResponse, 'orders' | 'menuItems' | 'stockItems' | 'stockMovements' | 'people'>;

/** Such as 2026-12-28T09:00:00.000Z. */
const utc = (column: string): string => `to_char(${column} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;

/** How everything named on one page of the feed looks now. */
export async function readSnapshots(client: PoolClient, changes: readonly SyncChange[]): Promise<Snapshots> {
  const recordsOf = (...kinds: string[]): string[] => [
    ...new Set(changes.filter(({ kind }) => kinds.includes(kind)).map(({ recordId }) => recordId)),
  ];
  const orders = await readOrders(client, recordsOf('orderCreated', 'orderChanged'));
  const stockMovements = await readMovements(
    client,
    changes.filter(({ kind }) => kind === 'stockMoved').map(({ mutationId }) => mutationId),
  );
  const staffIds = [
    ...orders.flatMap((order) => [
      order.createdBy,
      ...order.payments.map(({ takenBy }) => takenBy),
      ...order.refunds.map(({ givenBy }) => givenBy),
    ]),
    ...stockMovements.map(({ staffId }) => staffId),
  ];
  return {
    orders,
    menuItems: await readMenuItems(client, recordsOf('menuItemSaved')),
    stockItems: await readStockItems(client, recordsOf('stockItemSaved', 'stockMoved')),
    stockMovements,
    people: await readPeople(client, [...new Set(staffIds)]),
  };
}

/** The amounts were checked when they were saved, so JSON holds every one of them exactly. */
async function readOrders(client: PoolClient, orderIds: readonly string[]): Promise<Snapshots['orders']> {
  if (orderIds.length === 0) return [];
  const result = await client.query<Snapshots['orders'][number]>(
    `SELECT o.order_id AS "orderId", o.version, o.device_id AS "deviceId", o.order_number AS "orderNumber",
       o.business_date::text AS "businessDate", o.order_type AS "orderType", o.stage, o.table_name AS "tableName",
       o.customer_name AS "customerName", o.customer_phone AS "customerPhone",
       o.delivery_address AS "deliveryAddress", o.is_deleted AS "isDeleted", o.review_reason AS "reviewReason",
       ${utc('o.edited_at')} AS "editedAt", o.created_by AS "createdBy", ${utc('o.created_at')} AS "createdAt",
       json_build_object('linesPaisa', o.lines_paisa, 'discountPaisa', o.discount_paisa,
         'chargesPaisa', o.charges_paisa, 'taxPaisa', o.tax_paisa, 'totalPaisa', o.total_paisa) AS totals,
       (SELECT json_agg(json_build_object('lineId', l.line_id, 'menuItemId', l.menu_item_id, 'itemName', l.item_name,
            'sizeName', l.size_name, 'unitPricePaisa', l.unit_price_paisa, 'quantity', l.quantity,
            'discountPaisa', l.discount_paisa, 'note', l.note) ORDER BY l.position)
        FROM order_lines l WHERE l.restaurant_id = o.restaurant_id AND l.order_id = o.order_id
                             AND l.details_version = o.details_version) AS lines,
       (SELECT coalesce(json_agg(json_build_object('paymentId', p.payment_id, 'method', p.method,
            'amountPaisa', p.amount_paisa, 'tenderedPaisa', p.tendered_paisa, 'reference', p.reference,
            'takenBy', p.taken_by, 'takenAt', ${utc('p.taken_at')}) ORDER BY p.payment_id), '[]')
        FROM payments p WHERE p.restaurant_id = o.restaurant_id AND p.order_id = o.order_id) AS payments,
       (SELECT coalesce(json_agg(json_build_object('refundId', r.refund_id, 'amountPaisa', r.amount_paisa,
            'givenBy', r.given_by, 'givenAt', ${utc('r.given_at')}) ORDER BY r.refund_id), '[]')
        FROM refunds r WHERE r.restaurant_id = o.restaurant_id AND r.order_id = o.order_id) AS refunds
     FROM orders o WHERE o.order_id = ANY ($1::uuid[]) ORDER BY o.order_id`,
    [orderIds],
  );
  return result.rows;
}

async function readMenuItems(client: PoolClient, itemIds: readonly string[]): Promise<Snapshots['menuItems']> {
  if (itemIds.length === 0) return [];
  const result = await client.query<Snapshots['menuItems'][number]>(
    `SELECT m.menu_item_id AS "menuItemId", m.version, m.category, m.heading, m.name, m.picture,
       m.size_set AS "sizeSet", m.sauces, m.is_on_sale AS "isOnSale", m.is_removed AS "isRemoved",
       (SELECT json_agg(p.price_paisa ORDER BY p.size_index) FROM menu_prices p
        WHERE p.restaurant_id = m.restaurant_id AND p.menu_item_id = m.menu_item_id AND p.version = m.version) AS prices
     FROM menu_items m WHERE m.menu_item_id = ANY ($1::uuid[]) ORDER BY m.menu_item_id`,
    [itemIds],
  );
  return result.rows;
}

async function readStockItems(client: PoolClient, itemIds: readonly string[]): Promise<Snapshots['stockItems']> {
  if (itemIds.length === 0) return [];
  const result = await client.query<Omit<Snapshots['stockItems'][number], 'reorderBelow'> & { reorderBelow: string }>(
    `SELECT stock_item_id AS "stockItemId", version, name, unit, reorder_below AS "reorderBelow",
            is_removed AS "isRemoved"
     FROM stock_items WHERE stock_item_id = ANY ($1::uuid[]) ORDER BY stock_item_id`,
    [itemIds],
  );
  return result.rows.map((row) => ({ ...row, reorderBelow: toSafeNumber(row.reorderBelow) }));
}

async function readMovements(client: PoolClient, mutationIds: readonly string[]): Promise<Snapshots['stockMovements']> {
  if (mutationIds.length === 0) return [];
  const result = await client.query<
    Omit<Snapshots['stockMovements'][number], 'changeAmount'> & { changeAmount: string }
  >(
    `SELECT movement_id AS "movementId", stock_item_id AS "stockItemId", change_amount AS "changeAmount",
            staff_id AS "staffId", ${utc('moved_at')} AS "movedAt"
     FROM stock_movements WHERE mutation_id = ANY ($1::uuid[]) ORDER BY movement_id`,
    [mutationIds],
  );
  return result.rows.map((row) => ({ ...row, changeAmount: toSafeNumber(row.changeAmount) }));
}

async function readPeople(client: PoolClient, staffIds: readonly string[]): Promise<Snapshots['people']> {
  if (staffIds.length === 0) return [];
  const result = await client.query<Snapshots['people'][number]>(
    'SELECT staff_id AS "staffId", name, role FROM staff WHERE staff_id = ANY ($1::uuid[]) ORDER BY staff_id',
    [staffIds],
  );
  return result.rows;
}

export async function findPicture(client: PoolClient, pictureId: string): Promise<string | null> {
  const result = await client.query<{ image: Buffer }>('SELECT image FROM menu_pictures WHERE picture_id = $1', [
    pictureId,
  ]);
  return result.rows[0]?.image.toString('base64') ?? null;
}
