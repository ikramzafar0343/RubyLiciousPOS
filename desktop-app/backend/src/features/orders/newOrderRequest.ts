import { createHash } from 'node:crypto';
import { checkDeliveryAddress, checkPayment, isUuid, RuleError, type Paisa } from '@ruby/business-rules';
import { canonicalJson, type OrderLinePayload, type OrderType, type PaymentPayload } from '@ruby/contracts';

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

/** The same order always gives the same checksum, whatever order its fields arrive in. */
export function checksumOf(request: NewOrderRequest): string {
  return createHash('sha256').update(canonicalJson(request)).digest('hex');
}
