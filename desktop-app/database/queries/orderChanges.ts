import type { OrderStage, OrderTotals, Paisa } from '@ruby/business-rules';
import type { OrderChangeKind, OrderLinePayload, OrderSnapshot, OrderType } from '@ruby/contracts';
import type { SqliteDatabase } from '../connection/sqliteDatabase.ts';
import { insertOrderLine } from './orders.ts';
import { markLookedAt } from './review.ts';

export interface NewOrderChange {
  readonly changeId: string;
  readonly requestChecksum: string;
  readonly orderId: string;
  readonly version: number;
  readonly kind: OrderChangeKind;
  readonly staffId: string;
  readonly approvalId: string | null;
  readonly reason: string | null;
  readonly before: unknown;
  readonly after: unknown;
  readonly changedAt: string;
}

export interface SavedOrderChange {
  readonly orderId: string;
  readonly requestChecksum: string;
}

export function findOrderChange(database: SqliteDatabase, changeId: string): SavedOrderChange | undefined {
  return database
    .prepare('SELECT order_id AS orderId, request_checksum AS requestChecksum FROM order_changes WHERE change_id = ?')
    .get(changeId) as SavedOrderChange | undefined;
}

export function insertOrderChange(database: SqliteDatabase, change: NewOrderChange): void {
  database
    .prepare(
      `INSERT INTO order_changes (change_id, request_checksum, order_id, version, kind, staff_id, approval_id,
                                  reason, before_change, after_change, changed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      change.changeId,
      change.requestChecksum,
      change.orderId,
      change.version,
      change.kind,
      change.staffId,
      change.approvalId,
      change.reason,
      JSON.stringify(change.before),
      JSON.stringify(change.after),
      change.changedAt,
    );
}

export interface OrderUpdate {
  readonly orderId: string;
  readonly version: number;
  readonly stage: OrderStage;
  readonly orderType: OrderType;
  readonly tableName: string | null;
  readonly customerPhone: string | null;
  readonly deliveryAddress: string | null;
  readonly totals: OrderTotals;
  readonly isHidden: boolean;
  /** Set when the items or details changed, not when only the stage moved. */
  readonly editedAt: string | null;
}

export function updateOrder(database: SqliteDatabase, order: OrderUpdate): void {
  database
    .prepare(
      `UPDATE orders SET version = ?, stage = ?, order_type = ?, table_name = ?, customer_phone = ?,
         delivery_address = ?, lines_paisa = ?, discount_paisa = ?, charges_paisa = ?, tax_paisa = ?, total_paisa = ?,
         is_hidden = ?, edited_at = coalesce(?, edited_at)
       WHERE order_id = ?`,
    )
    .run(
      order.version,
      order.stage,
      order.orderType,
      order.tableName,
      order.customerPhone,
      order.deliveryAddress,
      order.totals.linesPaisa,
      order.totals.discountPaisa,
      order.totals.chargesPaisa,
      order.totals.taxPaisa,
      order.totals.totalPaisa,
      order.isHidden ? 1 : 0,
      order.editedAt,
      order.orderId,
    );
}

/** The items before this change stay in `order_changes`. */
export function replaceOrderLines(database: SqliteDatabase, orderId: string, lines: readonly OrderLinePayload[]): void {
  database.prepare('DELETE FROM order_lines WHERE order_id = ?').run(orderId);
  lines.forEach((line, index) => insertOrderLine(database, orderId, index + 1, line));
}

export interface NewRefund {
  readonly refundId: string;
  readonly orderId: string;
  readonly changeId: string;
  readonly amountPaisa: Paisa;
  readonly shiftId: string;
  readonly staffId: string;
  readonly givenAt: string;
}

export function insertRefund(database: SqliteDatabase, refund: NewRefund): void {
  database
    .prepare(
      `INSERT INTO refunds (refund_id, order_id, change_id, method, amount_paisa, shift_id, given_by, given_at)
       VALUES (?, ?, ?, 'cash', ?, ?, ?, ?)`,
    )
    .run(
      refund.refundId,
      refund.orderId,
      refund.changeId,
      refund.amountPaisa,
      refund.shiftId,
      refund.staffId,
      refund.givenAt,
    );
}

/** A refund given on another device. It belongs to no shift and no change here. */
export function insertDownloadedRefund(
  database: SqliteDatabase,
  orderId: string,
  refund: OrderSnapshot['refunds'][number],
): void {
  database
    .prepare(
      `INSERT INTO refunds (refund_id, order_id, change_id, method, amount_paisa, shift_id, given_by, given_at)
       VALUES (?, ?, NULL, 'cash', ?, NULL, ?, ?)`,
    )
    .run(refund.refundId, orderId, refund.amountPaisa, refund.givenBy, refund.givenAt);
}

/** A manager looked at the order and found it right. */
export function acceptReview(database: SqliteDatabase, orderId: string, lookedAt: string): void {
  database.prepare('UPDATE orders SET review_reason = NULL WHERE order_id = ?').run(orderId);
  markLookedAt(database, orderId, lookedAt);
}

export interface NewApproval {
  readonly approvalId: string;
  readonly action: string;
  readonly recordId: string;
  readonly askedBy: string;
  readonly approvedBy: string;
  readonly reason: string | null;
  readonly approvedAt: string;
}

export function insertApproval(database: SqliteDatabase, approval: NewApproval): void {
  database
    .prepare(
      `INSERT INTO approvals (approval_id, action, record_id, asked_by, approved_by, reason, approved_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      approval.approvalId,
      approval.action,
      approval.recordId,
      approval.askedBy,
      approval.approvedBy,
      approval.reason,
      approval.approvedAt,
    );
}
