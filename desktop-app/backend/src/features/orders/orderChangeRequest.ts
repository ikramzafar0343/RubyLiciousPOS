import {
  checkDeliveryAddress,
  checkPayment,
  isUuid,
  moveStage,
  RuleError,
  toPaisa,
  type OrderStage,
  type OrderTotals,
  type Paisa,
} from '@ruby/business-rules';
import { canonicalJson, type OrderLinePayload, type OrderType, type PaymentPayload } from '@ruby/contracts';
import type { OrderView } from '@ruby/desktop-database';

/** The whole order as it should be after the change. The screen makes the IDs once and reuses them on a retry. */
export interface OrderChangeRequest {
  readonly changeId: string;
  readonly orderId: string;
  /** The version the person was looking at. */
  readonly version: number;
  readonly stage: OrderStage;
  readonly orderType: OrderType;
  readonly tableName: string | null;
  readonly customerPhone: string | null;
  readonly deliveryAddress: string | null;
  readonly lines: readonly OrderLinePayload[];
  readonly payment: PaymentPayload | null;
  readonly refund: { readonly refundId: string; readonly amountPaisa: Paisa } | null;
  /** Hides the order from every list. An open order is cancelled too, and all its money is given back. */
  readonly isDeleted: boolean;
  /** A manager says that an order in "Needs review" is right as it is. Nothing else changes with it. */
  readonly isReviewed: boolean;
  readonly reason: string | null;
}

export interface CheckedChange {
  readonly stage: OrderStage;
  /** This change cancels or deletes the order. */
  readonly isClosing: boolean;
  readonly areDetailsChanged: boolean;
  readonly areLinesChanged: boolean;
  /** Money kept after this change. */
  readonly keptPaisa: Paisa;
}

const isOpen = (stage: OrderStage): boolean => stage !== 'completed' && stage !== 'cancelled';

/** Checks every rule that does not depend on who is asking. */
export function checkOrderChange(
  order: OrderView,
  request: OrderChangeRequest,
  totals: OrderTotals,
  isOnline: boolean,
): CheckedChange {
  if (order.version !== request.version) {
    throw new RuleError('orderChangedMeanwhile', 'This order was changed. Open it again');
  }
  checkIds(request);
  checkDeliveryAddress(request.orderType, request.deliveryAddress);
  const target = request.isDeleted && isOpen(order.stage) ? 'cancelled' : request.stage;
  const stage = target === order.stage ? target : moveStage(order.stage, target);
  const isClosed = request.isDeleted || stage === 'cancelled';
  const isClosing = request.isDeleted || (isClosed && order.stage !== 'cancelled');
  const areLinesChanged = canonicalJson(order.lines) !== canonicalJson(request.lines);
  const areDetailsChanged =
    areLinesChanged ||
    order.orderType !== request.orderType ||
    order.tableName !== request.tableName ||
    order.customerPhone !== request.customerPhone ||
    order.deliveryAddress !== request.deliveryAddress;
  if (!order.isFromHere && !isOnline && (isClosing || areDetailsChanged || request.refund)) {
    throw new RuleError('needsInternet', 'This order is from another counter. Change it when the internet is back');
  }
  if (request.isReviewed) {
    checkReview(order, request, areDetailsChanged || stage !== order.stage);
    return { stage, isClosing, areDetailsChanged, areLinesChanged, keptPaisa: order.keptPaisa };
  }
  // Money that is still kept for a cancelled order can be given back.
  if (order.stage === 'cancelled' && !request.isDeleted && !request.refund) {
    throw new RuleError('orderCancelled', 'A cancelled order cannot be changed');
  }
  if (isClosed && areDetailsChanged) {
    throw new RuleError('orderClosing', 'Cancel an order without changing its items');
  }
  const isMoneyTouched = request.payment !== null || request.refund !== null || areDetailsChanged || isClosing;
  const keptPaisa = isMoneyTouched ? settle(order, request, totals.totalPaisa, isClosed) : order.keptPaisa;
  const needsReason = isClosing || request.refund !== null || (order.keptPaisa > 0 && areDetailsChanged);
  if (needsReason && request.reason === null) throw new RuleError('reasonMissing', 'Write the reason');
  if (!areDetailsChanged && stage === order.stage && !request.payment && !request.refund && !request.isDeleted) {
    throw new RuleError('nothingChanged', 'Nothing was changed');
  }
  return { stage, isClosing, areDetailsChanged, areLinesChanged, keptPaisa };
}

function checkReview(order: OrderView, request: OrderChangeRequest, isAnythingElse: boolean): void {
  if (order.reviewReason === null) throw new RuleError('nothingChanged', 'This order needs no review any more');
  if (isAnythingElse || request.payment || request.refund || request.isDeleted) {
    throw new RuleError('reviewAlone', 'Finish the review before you change the order');
  }
}

function checkIds(request: OrderChangeRequest): void {
  const ids = [
    request.changeId,
    ...request.lines.flatMap((line) => [line.lineId, line.menuItemId]),
    ...(request.payment ? [request.payment.paymentId] : []),
    ...(request.refund ? [request.refund.refundId] : []),
  ];
  if (!ids.every(isUuid)) throw new RuleError('idInvalid', 'The change contains an ID that is not valid');
}

/** After a change an order is paid exactly, or not paid at all. Nobody is left owing or overcharged by mistake. */
function settle(order: OrderView, request: OrderChangeRequest, totalPaisa: Paisa, isClosed: boolean): Paisa {
  const { payment, refund } = request;
  if (payment && refund) throw new RuleError('paymentAndRefund', 'Take money or give it back, not both');
  if (refund && (refund.amountPaisa <= 0 || refund.amountPaisa > order.keptPaisa)) {
    throw new RuleError('refundTooLarge', 'The refund is more than the money received');
  }
  if (isClosed) {
    if (payment) throw new RuleError('orderClosing', 'A cancelled order cannot take money');
    if ((refund?.amountPaisa ?? 0) !== Math.max(0, order.keptPaisa)) {
      throw new RuleError('refundIncomplete', 'Give all the money back before the order is cancelled');
    }
    return toPaisa(0);
  }
  if (payment) checkPayment(payment, toPaisa(Math.max(0, totalPaisa - order.keptPaisa)));
  const kept = toPaisa(order.keptPaisa + (payment?.amountPaisa ?? 0) - (refund?.amountPaisa ?? 0));
  if (kept !== 0 && kept !== totalPaisa) {
    throw new RuleError('moneyDoesNotMatch', 'The money received must match the order total');
  }
  return kept;
}
