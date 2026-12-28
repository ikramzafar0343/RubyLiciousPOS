import {
  calculateOrderTotals,
  checkDeliveryAddress,
  checkPayment,
  orderChangeAction,
  RuleError,
} from '@ruby/business-rules';
import type { OrderChangedPayload } from '@ruby/contracts';

/** Checks one change by itself, before it meets the order. Returns why a person must look at it, or null. */
export function findOrderChangeProblem(change: OrderChangedPayload): string | null {
  const { details, payment, refund, stage, isDeleted } = change;
  const needed = orderChangeAction({
    hasRefund: refund !== null,
    isClosing: isDeleted || stage === 'cancelled',
    areDetailsChanged: details !== null,
    wasPaid: change.action === 'changePaidOrder',
    isReview: change.change === 'reviewed',
    hasPayment: payment !== null,
  });
  if (needed !== change.action) return 'actionWrong';
  try {
    if (details) {
      const totals = calculateOrderTotals({ ...details.totals, lines: details.lines });
      if (totals.totalPaisa !== details.totals.totalPaisa || totals.linesPaisa !== details.totals.linesPaisa) {
        return 'totalsDiffer';
      }
      checkDeliveryAddress(details.orderType, details.deliveryAddress);
    }
    // How much was due is settled with the order, because another device may have taken money too.
    if (payment) checkPayment(payment, payment.amountPaisa);
    return refund?.amountPaisa === 0 ? 'refundInvalid' : null;
  } catch (error) {
    if (error instanceof RuleError) return error.code;
    throw error;
  }
}
