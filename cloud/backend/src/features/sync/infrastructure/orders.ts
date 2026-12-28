import type { StaffRole } from '@ruby/business-rules';
import type { OrderCreatedPayload, OrderLinePayload, PaymentPayload } from '@ruby/contracts';
import type { PoolClient } from 'pg';
import { insertActivity } from './activity.ts';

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

/** Saves all these orders with one query for each table. Run it inside `trySave`. */
export async function insertOrders(
  client: PoolClient,
  restaurantId: string,
  orders: readonly NewOrder[],
): Promise<void> {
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

  await insertOrderLines(
    client,
    restaurantId,
    orders.map(({ orderId, order }) => ({ orderId, detailsVersion: 1, lines: order.lines })),
  );
  await insertPayments(
    client,
    restaurantId,
    orders.flatMap(({ order, ...entry }) =>
      order.payment ? [{ ...entry, ...order.payment, shiftId: order.shiftId ?? null }] : [],
    ),
  );
  await insertActivity(
    client,
    restaurantId,
    orders.map((order) => ({ ...order, recordId: order.orderId, action: 'orderCreated' })),
  );
}

export interface NewPayment extends PaymentPayload {
  readonly orderId: string;
  readonly deviceId: string;
  readonly staffId: string;
  readonly occurredAt: string;
  readonly shiftId: string | null;
}

export async function insertPayments(
  client: PoolClient,
  restaurantId: string,
  rows: readonly NewPayment[],
): Promise<void> {
  if (rows.length === 0) return;
  await client.query(
    `INSERT INTO payments (restaurant_id, payment_id, order_id, device_id, method, amount_paisa, tendered_paisa,
                           reference, taken_by, taken_at, shift_id)
     SELECT $1, "paymentId", "orderId", "deviceId", method, "amountPaisa", "tenderedPaisa",
            reference, "staffId", "occurredAt", "shiftId"
     FROM json_to_recordset($2::json) AS p (
       "paymentId" uuid, "orderId" uuid, "deviceId" uuid, method text, "amountPaisa" bigint, "tenderedPaisa" bigint,
       reference text, "staffId" uuid, "occurredAt" timestamptz, "shiftId" uuid)`,
    [restaurantId, JSON.stringify(rows)],
  );
}

export interface OrderLines {
  readonly orderId: string;
  /** The version of the order that these lines belong to. Older lines stay. */
  readonly detailsVersion: number;
  readonly lines: readonly OrderLinePayload[];
}

export async function insertOrderLines(
  client: PoolClient,
  restaurantId: string,
  orders: readonly OrderLines[],
): Promise<void> {
  const lineRows = orders.flatMap(({ orderId, detailsVersion, lines }) =>
    lines.map((line, index) => ({ ...line, orderId, detailsVersion, position: index + 1 })),
  );
  await client.query(
    `INSERT INTO order_lines (restaurant_id, line_id, order_id, details_version, position, menu_item_id, item_name, size_name,
                              unit_price_paisa, quantity, discount_paisa, note)
     SELECT $1, "lineId", "orderId", "detailsVersion", position, "menuItemId", "itemName", "sizeName",
            "unitPricePaisa", quantity, "discountPaisa", note
     FROM json_to_recordset($2::json) AS l (
       "lineId" uuid, "orderId" uuid, "detailsVersion" integer, position integer, "menuItemId" uuid, "itemName" text, "sizeName" text,
       "unitPricePaisa" bigint, quantity integer, "discountPaisa" bigint, note text)`,
    [restaurantId, JSON.stringify(lineRows)],
  );
}
