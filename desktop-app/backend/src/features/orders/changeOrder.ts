import { calculateOrderTotals, RuleError } from '@ruby/business-rules';
import type { OrderChangedPayload } from '@ruby/contracts';
import {
  acceptReview,
  findOpenShift,
  findOrder,
  findOrderChange,
  insertOrderChange,
  insertPayment,
  insertRefund,
  isRefusedByCloud,
  inTransaction,
  replaceOrderLines,
  updateOrder,
  type OrderView,
  type SqliteDatabase,
} from '@ruby/desktop-database';
import {
  actionOf,
  activityOf,
  changedParts,
  checkOrderChange,
  describeChange,
  kindOf,
  kitchenLines,
  type OrderChangeRequest,
} from '@ruby/orders';
import { addToOutbox, approvalFor } from '../outbox/addToOutbox.ts';
import { queueOrderPapers } from '../printing/queuePapers.ts';
import { authorise, logActivity, type Actor } from '../staff/approval.ts';
import { checksumOf } from './checksum.ts';

export interface ChangeOrderResult {
  readonly orderNumber: string;
  /** True when this exact change was already saved, for example after a second tap. */
  readonly alreadySaved: boolean;
}

/**
 * Changes a saved order: its items, details, stage, payment, refund, or all of them together. The change, the
 * money, the approval, the activity and the print jobs are saved together or not at all.
 */
export function changeOrder(
  database: SqliteDatabase,
  request: OrderChangeRequest,
  actor: Actor,
  now: Date,
  /** Another counter's order may be edited only while this PC is online (SYN-16). */
  isOnline = false,
): ChangeOrderResult {
  const requestChecksum = checksumOf(request);
  return inTransaction(database, () => {
    const saved = findOrderChange(database, request.changeId);
    if (saved) {
      if (saved.requestChecksum !== requestChecksum) {
        throw new RuleError('changeIdReused', 'This change was already saved with different details');
      }
      return { orderNumber: findOrder(database, saved.orderId)?.orderNumber ?? '', alreadySaved: true };
    }
    const order = findOrder(database, request.orderId);
    if (!order) throw new RuleError('orderNotFound', 'This order is not here any more');
    const totals = calculateOrderTotals({ ...order, lines: request.lines });
    const change = checkOrderChange(order, request, totals, isOnline);
    const detail = describeChange(order, request, totals);
    const action = actionOf(order, request, change);
    const approvalId = authorise(
      database,
      actor,
      { action, recordId: order.orderId, reason: request.reason, detail },
      now,
    );
    const changedAt = now.toISOString();
    const kind = kindOf(request, change);
    insertOrderChange(database, {
      changeId: request.changeId,
      requestChecksum,
      orderId: order.orderId,
      version: order.version + 1,
      kind,
      staffId: actor.staff.staffId,
      approvalId,
      reason: request.reason,
      before: order,
      after: { ...request, stage: change.stage, totals },
      changedAt,
    });
    updateOrder(database, {
      ...request,
      version: order.version + 1,
      stage: change.stage,
      totals,
      isHidden: request.isDeleted,
      editedAt: change.areDetailsChanged ? changedAt : null,
    });
    if (change.areLinesChanged) replaceOrderLines(database, order.orderId, request.lines);
    const shiftId = saveMoney(database, order, request, actor, now);
    // After a refused entry the cloud takes no more work for this order, so a review ends on this PC.
    if (!request.isReviewed || !isRefusedByCloud(database, order.orderId)) {
      const approval = approvalFor(approvalId, actor.manager);
      const payload: OrderChangedPayload = {
        ...changedParts(order, request, change, totals),
        change: kind,
        action,
        approval,
        shiftId,
      };
      addToOutbox(
        database,
        { kind: 'orderChanged', recordId: order.orderId, staffId: actor.staff.staffId, payload },
        now,
      );
    }
    if (request.isReviewed) acceptReview(database, order.orderId, changedAt);
    queueOrderPapers(
      database,
      {
        orderId: order.orderId,
        ...kitchenLines(order, request, change),
        isPaidNow: request.payment !== null && change.keptPaisa > 0,
        isCashMoved: request.payment?.method === 'cash' || request.refund !== null,
      },
      now,
    );
    logActivity(database, actor.staff, activityOf(kind, change), order.orderId, detail, now);
    return { orderNumber: order.orderNumber, alreadySaved: false };
  });
}

function saveMoney(
  database: SqliteDatabase,
  order: OrderView,
  { payment, refund, changeId }: OrderChangeRequest,
  { staff }: Actor,
  now: Date,
): string | null {
  if (!payment && !refund) return null;
  const shift = findOpenShift(database);
  if (!shift) throw new RuleError('shiftNotOpen', 'Start a shift before you take or give back money');
  const time = now.toISOString();
  if (payment) insertPayment(database, order.orderId, payment, staff.staffId, time, shift.shiftId);
  if (refund) {
    insertRefund(database, {
      ...refund,
      orderId: order.orderId,
      changeId,
      shiftId: shift.shiftId,
      staffId: staff.staffId,
      givenAt: time,
    });
  }
  return shift.shiftId;
}
