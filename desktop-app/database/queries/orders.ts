import type { Paisa } from '@ruby/business-rules';
import type { OrderCreatedPayload, OrderLinePayload } from '@ruby/contracts';
import type { SqliteDatabase } from '../connection/sqliteDatabase.ts';

export interface NewOrder extends Omit<OrderCreatedPayload, 'shiftId' | 'payment'> {
  readonly orderId: string;
  readonly requestChecksum: string;
  readonly staffId: string;
  readonly createdAt: string;
  /** Set only for an order downloaded from another device. */
  readonly sourceDeviceId: string | null;
}

export interface SavedOrder {
  readonly orderNumber: string;
  readonly totalPaisa: Paisa;
  readonly requestChecksum: string;
}

export function findSavedOrder(database: SqliteDatabase, orderId: string): SavedOrder | undefined {
  return database
    .prepare(
      `SELECT order_number AS orderNumber, total_paisa AS totalPaisa, request_checksum AS requestChecksum
              FROM orders WHERE order_id = ?`,
    )
    .get(orderId) as SavedOrder | undefined;
}

export function insertOrder(database: SqliteDatabase, order: NewOrder): void {
  database
    .prepare(
      `INSERT INTO orders (
                order_id, request_checksum, order_number, business_date, order_type, stage,
                table_name, customer_name, customer_phone, delivery_address,
                lines_paisa, discount_paisa, charges_paisa, tax_paisa, total_paisa, created_by, created_at,
                source_device_id
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      order.orderId,
      order.requestChecksum,
      order.orderNumber,
      order.businessDate,
      order.orderType,
      order.stage,
      order.tableName,
      order.customerName,
      order.customerPhone,
      order.deliveryAddress,
      order.totals.linesPaisa,
      order.totals.discountPaisa,
      order.totals.chargesPaisa,
      order.totals.taxPaisa,
      order.totals.totalPaisa,
      order.staffId,
      order.createdAt,
      order.sourceDeviceId,
    );
}

export function insertOrderLine(
  database: SqliteDatabase,
  orderId: string,
  position: number,
  line: OrderLinePayload,
): void {
  database
    .prepare(
      `INSERT INTO order_lines (
                line_id, order_id, position, menu_item_id, item_name, size_name,
                unit_price_paisa, quantity, discount_paisa, note
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      line.lineId,
      orderId,
      position,
      line.menuItemId,
      line.itemName,
      line.sizeName,
      line.unitPricePaisa,
      line.quantity,
      line.discountPaisa,
      line.note,
    );
}
