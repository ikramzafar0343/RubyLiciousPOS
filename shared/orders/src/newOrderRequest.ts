import {
  checkDeliveryAddress,
  checkPayment,
  isUuid,
  RuleError,
  type OrderTotals,
  type Paisa,
} from '@ruby/business-rules';
import type { OrderCreatedPayload, OrderLinePayload, OrderType, PaymentPayload } from '@ruby/contracts';

/** The cart sent by the Sale screen. The screen creates the IDs once and reuses them on every retry. */
export interface NewOrderRequest {
  readonly orderId: string;
  readonly orderType: OrderType;
  readonly stage: 'held' | 'kitchen';
  readonly tableName: string | null;
  readonly customerName: string | null;
  readonly customerPhone: string | null;
  readonly deliveryAddress: string | null;
  readonly lines: readonly OrderLinePayload[];
  readonly discountPaisa: Paisa;
  readonly chargesPaisa: Paisa;
  readonly taxPaisa: Paisa;
  readonly payment: PaymentPayload | null;
}

export function checkNewOrder(request: NewOrderRequest, totalPaisa: Paisa): void {
  const ids = [
    request.orderId,
    ...request.lines.flatMap((line) => [line.lineId, line.menuItemId]),
    ...(request.payment ? [request.payment.paymentId] : []),
  ];
  if (!ids.every(isUuid)) throw new RuleError('idInvalid', 'The order contains an ID that is not valid');
  checkDeliveryAddress(request.orderType, request.deliveryAddress);
  if (request.payment) checkPayment(request.payment, totalPaisa);
}

/** The new order as every other device will know it. */
export function createdPayload(
  request: NewOrderRequest,
  given: Pick<OrderCreatedPayload, 'orderNumber' | 'businessDate'> & {
    readonly totals: OrderTotals;
    readonly shiftId: string | null;
  },
): OrderCreatedPayload {
  return {
    orderNumber: given.orderNumber,
    businessDate: given.businessDate,
    orderType: request.orderType,
    stage: request.stage,
    tableName: request.tableName,
    customerName: request.customerName,
    customerPhone: request.customerPhone,
    deliveryAddress: request.deliveryAddress,
    lines: request.lines,
    totals: given.totals,
    payment: request.payment,
    shiftId: given.shiftId,
  };
}
