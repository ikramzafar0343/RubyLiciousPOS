import type { StaffRole } from '@ruby/business-rules';
import type { OrderCreatedPayload } from '@ruby/contracts';
import type { PoolClient } from 'pg';
import { isDataRefused } from '../../../platform/database.ts';

export interface NewOrder {
  readonly mutationId: string;
  readonly orderId: string;
  readonly deviceId: string;
  readonly staffId: string;
  readonly occurredAt: string;
  readonly order: OrderCreatedPayload;
}

export async function findStaffRoles(
  client: PoolClient,
  staffIds: readonly string[],
): Promise<ReadonlyMap<string, StaffRole>> {
  const result = await client.query<{ staff_id: string; role: StaffRole }>(
    'SELECT staff_id, role FROM staff WHERE staff_id = ANY ($1::uuid[])',
    [staffIds],
  );
  return new Map(result.rows.map((row) => [row.staff_id, row.role]));
}

/** Saves all these orders, or none of them and returns why the database refused. */
export async function tryInsertOrders(
  client: PoolClient,
  restaurantId: string,
  orders: readonly NewOrder[],
): Promise<string | null> {
  await client.query('SAVEPOINT new_orders');
  try {
    await insertOrders(client, restaurantId, orders);
    await client.query('RELEASE SAVEPOINT new_orders');
    return null;
  } catch (error) {
    if (!isDataRefused(error)) throw error;
    await client.query('ROLLBACK TO SAVEPOINT new_orders');
    return refusalReasons[error.constraint ?? ''] ?? 'databaseRefused';
  }
}

const refusalReasons: Readonly<Record<string, string>> = {
  orders_pkey: 'orderAlreadyExists',
  orders_number_once: 'orderNumberAlreadyUsed',
  order_lines_pkey: 'lineAlreadyExists',
  payments_pkey: 'paymentAlreadyExists',
};

async function insertOrders(client: PoolClient, restaurantId: string, orders: readonly NewOrder[]): Promise<void> {
  const orderRows = orders.map(({ order, ...entry }) => ({ ...entry, ...order, ...order.totals }));
  await client.query(
    `INSERT INTO orders (restaurant_id, order_id, device_id, order_number, business_date, order_type, stage,
                         table_name, customer_name, customer_phone, delivery_address,
                         lines_paisa, discount_paisa, charges_paisa, tax_paisa, total_paisa, created_by, created_at)
     SELECT $1, "orderId", "deviceId", "orderNumber", "businessDate", "orderType", stage,
            "tableName", "customerName", "customerPhone", "deliveryAddress",
            "linesPaisa", "discountPaisa", "chargesPaisa", "taxPaisa", "totalPaisa", "staffId", "occurredAt"
     FROM json_to_recordset($2::json) AS o (
       "orderId" uuid, "deviceId" uuid, "orderNumber" text, "businessDate" date, "orderType" text, stage text,
       "tableName" text, "customerName" text, "customerPhone" text, "deliveryAddress" text,
       "linesPaisa" bigint, "discountPaisa" bigint, "chargesPaisa" bigint, "taxPaisa" bigint, "totalPaisa" bigint,
       "staffId" uuid, "occurredAt" timestamptz)`,
    [restaurantId, JSON.stringify(orderRows)],
  );

  const lineRows = orders.flatMap(({ orderId, order }) =>
    order.lines.map((line, index) => ({ ...line, orderId, position: index + 1 })),
  );
  await client.query(
    `INSERT INTO order_lines (restaurant_id, line_id, order_id, position, menu_item_id, item_name, size_name,
                              unit_price_paisa, quantity, discount_paisa, note)
     SELECT $1, "lineId", "orderId", position, "menuItemId", "itemName", "sizeName",
            "unitPricePaisa", quantity, "discountPaisa", note
     FROM json_to_recordset($2::json) AS l (
       "lineId" uuid, "orderId" uuid, position integer, "menuItemId" uuid, "itemName" text, "sizeName" text,
       "unitPricePaisa" bigint, quantity integer, "discountPaisa" bigint, note text)`,
    [restaurantId, JSON.stringify(lineRows)],
  );

  const paymentRows = orders.flatMap(({ order, ...entry }) => (order.payment ? [{ ...entry, ...order.payment }] : []));
  await client.query(
    `INSERT INTO payments (restaurant_id, payment_id, order_id, device_id, method, amount_paisa, tendered_paisa,
                           reference, taken_by, taken_at)
     SELECT $1, "paymentId", "orderId", "deviceId", method, "amountPaisa", "tenderedPaisa",
            reference, "staffId", "occurredAt"
     FROM json_to_recordset($2::json) AS p (
       "paymentId" uuid, "orderId" uuid, "deviceId" uuid, method text, "amountPaisa" bigint, "tenderedPaisa" bigint,
       reference text, "staffId" uuid, "occurredAt" timestamptz)`,
    [restaurantId, JSON.stringify(paymentRows)],
  );

  await client.query(
    `INSERT INTO activity_log (restaurant_id, mutation_id, action, record_id, staff_id, device_id, happened_at)
     SELECT $1, "mutationId", 'orderCreated', "orderId", "staffId", "deviceId", "occurredAt"
     FROM json_to_recordset($2::json) AS a (
       "mutationId" uuid, "orderId" uuid, "staffId" uuid, "deviceId" uuid, "occurredAt" timestamptz)`,
    [restaurantId, JSON.stringify(orders)],
  );
}
