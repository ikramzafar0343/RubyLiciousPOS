import { createHash } from 'node:crypto';
import {
  calculateOrderTotals,
  createUuidV7,
  formatRupees,
  RuleError,
  type OrderTotals,
  type StaffAction,
} from '@ruby/business-rules';
import { canonicalJson } from '@ruby/contracts';
import {
  findOpenShift,
  findOrder,
  findOrderChange,
  insertOrderChange,
  insertPayment,
  insertPrintJob,
  insertRefund,
  inTransaction,
  readPrinterChoices,
  replaceOrderLines,
  updateOrder,
  type OrderChangeKind,
  type OrderView,
  type PrintDocument,
  type SqliteDatabase,
} from '@ruby/desktop-database';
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
    const change = checkOrderChange(order, request, totals);
    const detail = describe(order, request, totals);
    const approvalId = authorise(
      database,
      actor,
      { action: actionOf(order, request, change), recordId: order.orderId, reason: request.reason, detail },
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
    saveMoney(database, order, request, actor, now);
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
): void {
  if (!payment && !refund) return;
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
}

/** The one permission this change needs, the strictest first. */
function actionOf(order: OrderView, request: OrderChangeRequest, change: CheckedChange): StaffAction {
  if (request.refund) return 'refund';
  if (change.isClosed) return 'cancelOrder';
  if (change.areDetailsChanged) return order.keptPaisa > 0 ? 'changePaidOrder' : 'editUnpaidOrder';
  return request.payment ? 'takePayment' : 'createOrder';
}

function kindOf(request: OrderChangeRequest, change: CheckedChange): OrderChangeKind {
  if (request.isDeleted) return 'deleted';
  if (change.areDetailsChanged) return 'edited';
  return request.payment ? 'paid' : 'stageMoved';
}

function activityOf(kind: OrderChangeKind, change: CheckedChange): string {
  if (kind === 'stageMoved') return change.stage === 'cancelled' ? 'orderCancelled' : `order.${change.stage}`;
  return { deleted: 'orderDeleted', edited: 'orderEdited', paid: 'orderPaid' }[kind];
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
