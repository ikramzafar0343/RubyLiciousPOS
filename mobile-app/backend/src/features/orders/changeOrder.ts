import { calculateOrderTotals, RuleError } from '@ruby/business-rules';
import {
  findOrder,
  isRefusedByCloud,
  markLookedAt,
  putOrder,
  write,
  type OrderRecord,
  type Transaction,
} from '@ruby/mobile-database';
import {
  actionOf,
  activityOf,
  changedParts,
  checkOrderChange,
  describeChange,
  kindOf,
  type OrderChangeRequest,
} from '@ruby/orders';
import { addToOutbox, approvalFor } from '../outbox/addToOutbox.ts';
import { requireShift } from '../shifts/shifts.ts';
import { authorise, logActivity, type Actor } from '../staff/approval.ts';
import { checksumOf } from './checksum.ts';

export interface ChangeOrderResult {
  readonly orderNumber: string;
  /** True when this exact change was already saved, for example after a second tap. */
  readonly alreadySaved: boolean;
}

/**
 * Changes a saved order: its items, details, stage, payment, refund, or all of them together. The change, the
 * money, the approval, the activity and the sync entry are saved together or not at all.
 */
export async function changeOrder(
  database: IDBDatabase,
  request: OrderChangeRequest,
  actor: Actor,
  now: Date,
  /** Another device's order may be edited only while this phone is online (SYN-16). */
  isOnline: boolean,
): Promise<ChangeOrderResult> {
  const requestChecksum = await checksumOf(request);
  return write(database, async (tables) => {
    const earlier = await tables.get('orderChanges', request.changeId);
    if (earlier) {
      if (earlier.requestChecksum !== requestChecksum) {
        throw new RuleError('changeIdReused', 'This change was already saved with different details');
      }
      return { orderNumber: (await findOrder(tables, earlier.orderId))?.orderNumber ?? '', alreadySaved: true };
    }
    const order = await findOrder(tables, request.orderId);
    const record = await tables.get('orders', request.orderId);
    if (!order || !record) throw new RuleError('orderNotFound', 'This order is not here any more');
    const totals = calculateOrderTotals({ ...order, lines: request.lines });
    const change = checkOrderChange(order, request, totals, isOnline);
    const detail = describeChange(order, request, totals);
    const action = actionOf(order, request, change);
    const { orderId } = order;
    const { staffId } = actor.staff;
    const approvalId = await authorise(
      tables,
      actor,
      { action, recordId: orderId, reason: request.reason, detail },
      now,
    );
    const changedAt = now.toISOString();
    const kind = kindOf(request, change);
    const version = order.version + 1;
    await tables.add('orderChanges', {
      changeId: request.changeId,
      requestChecksum,
      orderId,
      version,
      kind,
      staffId,
      approvalId,
      reason: request.reason,
      before: order,
      after: { ...request, stage: change.stage, totals },
      changedAt,
    });
    const shiftId = request.payment || request.refund ? (await requireShift(tables)).shiftId : null;
    await putOrder(tables, {
      ...record,
      ...moneyAfter(record, request, staffId, changedAt, shiftId),
      version,
      stage: change.stage,
      orderType: request.orderType,
      tableName: request.tableName,
      customerPhone: request.customerPhone,
      deliveryAddress: request.deliveryAddress,
      totals,
      lines: request.lines,
      isHidden: request.isDeleted,
      editedAt: change.areDetailsChanged ? changedAt : record.editedAt,
      reviewReason: request.isReviewed ? null : record.reviewReason,
    });
    // After a refused entry the cloud takes no more work for this order, so a review ends on this phone.
    if (!request.isReviewed || !(await isRefusedByCloud(tables, orderId))) {
      const approval = approvalFor(approvalId, actor.manager);
      const payload = {
        ...changedParts(order, request, change, totals),
        ...{ change: kind, action, approval, shiftId },
      };
      await addToOutbox(tables, { kind: 'orderChanged', recordId: orderId, staffId, payload }, now);
    }
    if (request.isReviewed) await markLookedAt(tables, orderId, changedAt);
    await closeCartOf(tables, orderId);
    await logActivity(tables, actor.staff, activityOf(kind, change), orderId, detail, now);
    return { orderNumber: order.orderNumber, alreadySaved: false };
  });
}

function moneyAfter(
  record: OrderRecord,
  { payment, refund }: OrderChangeRequest,
  staffId: string,
  time: string,
  shiftId: string | null,
): Pick<OrderRecord, 'payments' | 'refunds'> {
  return {
    payments: payment
      ? [...record.payments, { ...payment, takenBy: staffId, takenAt: time, shiftId }]
      : record.payments,
    refunds: refund ? [...record.refunds, { ...refund, givenBy: staffId, givenAt: time, shiftId }] : record.refunds,
  };
}

/** A cart that was opened from this order shows an older version now. */
async function closeCartOf(tables: Transaction, orderId: string): Promise<void> {
  const cart = await tables.setting('cart');
  if (typeof cart === 'object' && cart !== null && 'orderId' in cart && cart.orderId === orderId) {
    await tables.saveSetting('cart', null);
  }
}
