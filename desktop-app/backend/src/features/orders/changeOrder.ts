import { createHash } from 'node:crypto';
import {
  calculateOrderTotals,
  createUuidV7,
  formatRupees,
  orderChangeAction,
  RuleError,
  type OrderTotals,
} from '@ruby/business-rules';
import { canonicalJson, type OrderChangedPayload, type OrderChangeKind } from '@ruby/contracts';
import {
  acceptReview,
  findOpenShift,
  findOrder,
  findOrderChange,
  insertOrderChange,
  insertPayment,
  insertPrintJob,
  insertRefund,
  isRefusedByCloud,
  inTransaction,
  readPrinterChoices,
  replaceOrderLines,
  updateOrder,
  type OrderView,
  type PrintDocument,
  type SqliteDatabase,
} from '@ruby/desktop-database';
import { addToOutbox, approvalFor } from '../outbox/addToOutbox.ts';
import { authorise, logActivity, type Actor } from '../staff/approval.ts';
import { checkOrderChange, type CheckedChange, type OrderChangeRequest } from './orderChangeRequest.ts';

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
  const requestChecksum = createHash('sha256').update(canonicalJson(request)).digest('hex');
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
    const detail = describe(order, request, totals);
    const action = orderChangeAction({
      hasRefund: request.refund !== null,
      isClosing: change.isClosing,
      areDetailsChanged: change.areDetailsChanged,
      wasPaid: order.keptPaisa > 0,
      isReview: request.isReviewed,
      hasPayment: request.payment !== null,
    });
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
        ...payloadOf(order, request, change, totals),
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
    for (const document of documentsFor(database, order, request, change)) {
      insertPrintJob(database, {
        printJobId: createUuidV7(now),
        orderId: order.orderId,
        document,
        createdAt: changedAt,
      });
    }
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

/** Only what changed, so two counters that change different things do not disagree. */
function payloadOf(
  order: OrderView,
  request: OrderChangeRequest,
  change: CheckedChange,
  totals: OrderTotals,
): Omit<OrderChangedPayload, 'change' | 'action' | 'approval' | 'shiftId'> {
  const { orderType, tableName, customerPhone, deliveryAddress, lines, payment, refund, isDeleted, reason } = request;
  return {
    seenVersion: order.cloudVersion,
    stage: change.stage === order.stage ? null : change.stage,
    details: change.areDetailsChanged ? { orderType, tableName, customerPhone, deliveryAddress, lines, totals } : null,
    payment,
    refund,
    isDeleted,
    reason,
  };
}

function kindOf(request: OrderChangeRequest, change: CheckedChange): OrderChangeKind {
  if (request.isDeleted) return 'deleted';
  if (request.isReviewed) return 'reviewed';
  if (change.areDetailsChanged) return 'edited';
  return request.payment ? 'paid' : 'stageMoved';
}

function activityOf(kind: OrderChangeKind, change: CheckedChange): string {
  if (kind === 'stageMoved') return change.stage === 'cancelled' ? 'orderCancelled' : `order.${change.stage}`;
  return { deleted: 'orderDeleted', edited: 'orderEdited', paid: 'orderPaid', reviewed: 'orderReviewed' }[kind];
}

function describe(order: OrderView, request: OrderChangeRequest, totals: OrderTotals): string {
  const parts = [`${order.orderNumber}, ${formatRupees(totals.totalPaisa)}`];
  if (request.payment) parts.push(`took ${formatRupees(request.payment.amountPaisa)}`);
  if (request.refund) parts.push(`gave back ${formatRupees(request.refund.amountPaisa)}`);
  if (request.reason) parts.push(request.reason);
  return parts.join(', ');
}

/** The kitchen gets a ticket when an order is sent or its items change. A receipt is for a fully paid order. */
function documentsFor(
  database: SqliteDatabase,
  order: OrderView,
  request: OrderChangeRequest,
  change: CheckedChange,
): PrintDocument[] {
  const choices = readPrinterChoices(database);
  const isSentNow = change.stage === 'kitchen' && order.stage === 'held';
  const isWithKitchen = change.stage === 'kitchen' || change.stage === 'ready';
  const documents: PrintDocument[] = [];
  if (choices.printsKitchenTicket && (isSentNow || (isWithKitchen && change.areLinesChanged))) {
    documents.push('kitchen_ticket');
  }
  if (choices.printsReceipt && request.payment && change.keptPaisa > 0) documents.push('receipt');
  return documents;
}
