import type { OrderChangedPayload } from '@ruby/contracts';
import { toSafeNumber } from '../../../platform/database.ts';
import { mergeOrderChange, type MergedOrder, type OrderState } from '../domain/mergeOrderChange.ts';
import { insertOrderLines, insertPayments } from './orders.ts';
import type { Author } from './trySave.ts';

/** Changes one order. Returns why a person must look at the whole entry, or null. */
export async function saveOrderChange(author: Author, change: OrderChangedPayload): Promise<string | null> {
  const { client, restaurantId, entry } = author;
  const order = await lockOrder(author);
  if (!order) return 'orderUnknown';
  if (change.action === 'editUnpaidOrder' && order.keptPaisa > 0 && change.seenVersion >= order.version) {
    return 'approvalMissing';
  }
  const merged = mergeOrderChange(order, change, entry.deviceId);
  const about = { orderId: entry.recordId, deviceId: entry.deviceId, staffId: entry.staffId };
  const { payment, refund, shiftId } = change;
  if (payment) {
    await insertPayments(client, restaurantId, [{ ...payment, ...about, occurredAt: entry.occurredAt, shiftId }]);
  }
  if (refund) {
    await client.query(
      `INSERT INTO refunds (restaurant_id, refund_id, order_id, device_id, method, amount_paisa, reason, shift_id,
                            given_by, given_at)
       VALUES ($1, $2, $3, $4, 'cash', $5, $6, $7, $8, $9)`,
      [
        restaurantId,
        refund.refundId,
        entry.recordId,
        entry.deviceId,
        refund.amountPaisa,
        change.reason,
        shiftId,
        entry.staffId,
        entry.occurredAt,
      ],
    );
  }
  const version = order.version + 1;
  await updateOrder(author, order, merged, version);
  if (merged.areDetailsUsed) await replaceDetails(author, change, version);
  return null;
}

/** Holds the order until the transaction ends, so two devices change it one after the other. */
async function lockOrder({ client, entry }: Author): Promise<OrderState | null> {
  const result = await client.query<
    Omit<OrderState, 'totalPaisa' | 'keptPaisa'> & { totalPaisa: string; keptPaisa: string }
  >(
    `SELECT version, stage, is_deleted AS "isDeleted", total_paisa AS "totalPaisa",
            details_version AS "detailsVersion", coalesce(details_device_id, device_id) AS "detailsDeviceId",
            review_reason AS "reviewReason", review_version AS "reviewVersion",
            (SELECT coalesce(sum(p.amount_paisa), 0) FROM payments p
             WHERE p.restaurant_id = o.restaurant_id AND p.order_id = o.order_id)
            - (SELECT coalesce(sum(r.amount_paisa), 0) FROM refunds r
               WHERE r.restaurant_id = o.restaurant_id AND r.order_id = o.order_id) AS "keptPaisa"
     FROM orders o WHERE order_id = $1 FOR NO KEY UPDATE`,
    [entry.recordId],
  );
  const [row] = result.rows;
  if (!row) return null;
  return { ...row, totalPaisa: toSafeNumber(row.totalPaisa), keptPaisa: toSafeNumber(row.keptPaisa) };
}

async function updateOrder(
  { client, entry }: Author,
  before: OrderState,
  merged: MergedOrder,
  version: number,
): Promise<void> {
  const isSameReview = merged.reviewReason !== null && merged.reviewReason === before.reviewReason;
  const reviewVersion = merged.reviewReason === null ? null : isSameReview ? before.reviewVersion : version;
  const changed = await client.query(
    `UPDATE orders SET version = $3, stage = $4, is_deleted = $5, review_reason = $6, review_version = $7
     WHERE order_id = $1 AND version = $2`,
    [entry.recordId, before.version, version, merged.stage, merged.isDeleted, merged.reviewReason, reviewVersion],
  );
  if (changed.rowCount !== 1) throw new Error('The locked order was changed by someone else');
}

async function replaceDetails(author: Author, { details }: OrderChangedPayload, version: number): Promise<void> {
  if (!details) return;
  const { client, restaurantId, entry } = author;
  const { totals } = details;
  await client.query(
    `UPDATE orders SET order_type = $2, table_name = $3, customer_phone = $4, delivery_address = $5,
       lines_paisa = $6, discount_paisa = $7, charges_paisa = $8, tax_paisa = $9, total_paisa = $10,
       edited_at = $11, details_version = $12, details_device_id = $13
     WHERE order_id = $1`,
    [
      entry.recordId,
      details.orderType,
      details.tableName,
      details.customerPhone,
      details.deliveryAddress,
      totals.linesPaisa,
      totals.discountPaisa,
      totals.chargesPaisa,
      totals.taxPaisa,
      totals.totalPaisa,
      entry.occurredAt,
      version,
      entry.deviceId,
    ],
  );
  await insertOrderLines(client, restaurantId, [
    { orderId: entry.recordId, detailsVersion: version, lines: details.lines },
  ]);
}

/** Locks every order of a batch in one fixed order, so two devices never wait for each other. */
export async function lockOrders(client: Author['client'], recordIds: readonly string[]): Promise<void> {
  await client.query('SELECT 1 FROM orders WHERE order_id = ANY ($1::uuid[]) ORDER BY order_id FOR NO KEY UPDATE', [
    recordIds,
  ]);
}
