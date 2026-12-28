import { calculateOrderTotals, checkDeliveryAddress, checkPayment, RuleError } from '@ruby/business-rules';
import type { OrderCreatedPayload } from '@ruby/contracts';

/**
 * Works the order out again with the shared rules. Returns why a person must look at it, or null.
 * The sale already happened, so a difference never means it is thrown away.
 */
export function findOrderProblem(order: OrderCreatedPayload, numberSeries: string): string | null {
  if (!order.orderNumber.startsWith(`${numberSeries}-`)) return 'orderNumberWrongDevice';
  try {
    const totals = calculateOrderTotals({
      lines: order.lines,
      discountPaisa: order.totals.discountPaisa,
      chargesPaisa: order.totals.chargesPaisa,
      taxPaisa: order.totals.taxPaisa,
    });
    if (totals.totalPaisa !== order.totals.totalPaisa || totals.linesPaisa !== order.totals.linesPaisa) {
      return 'totalsDiffer';
    }
    checkDeliveryAddress(order.orderType, order.deliveryAddress);
    if (order.payment) checkPayment(order.payment, totals.totalPaisa);
    return null;
  } catch (error) {
    if (error instanceof RuleError) return error.code;
    throw error;
  }
}
