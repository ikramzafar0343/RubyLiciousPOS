import { formatRupees, orderChangeAction, type OrderChangeAction, type OrderTotals } from '@ruby/business-rules';
import type { OrderChangedPayload, OrderChangeKind, OrderLinePayload } from '@ruby/contracts';
import type { CheckedChange, OrderChangeRequest } from './orderChangeRequest.ts';
import type { OrderView } from './views.ts';

export const actionOf = (order: OrderView, request: OrderChangeRequest, change: CheckedChange): OrderChangeAction =>
  orderChangeAction({
    hasRefund: request.refund !== null,
    isClosing: change.isClosing,
    areDetailsChanged: change.areDetailsChanged,
    wasPaid: order.keptPaisa > 0,
    isReview: request.isReviewed,
    hasPayment: request.payment !== null,
  });

/** Only what changed, so two devices that change different things do not disagree. */
export function changedParts(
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

export function kindOf(request: OrderChangeRequest, change: CheckedChange): OrderChangeKind {
  if (request.isDeleted) return 'deleted';
  if (request.isReviewed) return 'reviewed';
  if (change.areDetailsChanged) return 'edited';
  return request.payment ? 'paid' : 'stageMoved';
}

/** The name of this change in the activity list. */
export function activityOf(kind: OrderChangeKind, change: CheckedChange): string {
  if (kind === 'stageMoved') return change.stage === 'cancelled' ? 'orderCancelled' : `order.${change.stage}`;
  return { deleted: 'orderDeleted', edited: 'orderEdited', paid: 'orderPaid', reviewed: 'orderReviewed' }[kind];
}

/** A few words for the activity list. */
export function describeChange(order: OrderView, request: OrderChangeRequest, totals: OrderTotals): string {
  const parts = [`${order.orderNumber}, ${formatRupees(totals.totalPaisa)}`];
  if (request.payment) parts.push(`took ${formatRupees(request.payment.amountPaisa)}`);
  if (request.refund) parts.push(`gave back ${formatRupees(request.refund.amountPaisa)}`);
  if (request.reason) parts.push(request.reason);
  return parts.join(', ');
}

/** What the kitchen was cooking for this order, and what it must cook now. Null when it has nothing to do. */
export function kitchenLines(
  order: OrderView,
  request: OrderChangeRequest,
  change: CheckedChange,
): {
  readonly kitchenHad: readonly OrderLinePayload[] | null;
  readonly kitchenNeeds: readonly OrderLinePayload[] | null;
} {
  const isInKitchen = order.stage === 'kitchen' || order.stage === 'ready';
  // Food that is ready cannot be stopped any more.
  const isTooLate = change.isClosing && order.stage === 'ready';
  const isCookedNow = !change.isClosing && (isInKitchen || (order.stage === 'held' && change.stage === 'kitchen'));
  return {
    kitchenHad: isInKitchen && !isTooLate ? order.lines : null,
    kitchenNeeds: isCookedNow ? request.lines : null,
  };
}
