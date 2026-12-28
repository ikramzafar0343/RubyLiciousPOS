import type { Paisa } from '../money/paisa.ts';
import { RuleError } from '../ruleError.ts';

export interface PaymentAmounts {
  readonly method: string;
  readonly amountPaisa: Paisa;
  readonly tenderedPaisa: Paisa | null;
}

export function checkDeliveryAddress(orderType: string, deliveryAddress: string | null): void {
  if (orderType === 'delivery' && !deliveryAddress) {
    throw new RuleError('addressMissing', 'A delivery order needs an address');
  }
}

export function checkPayment(payment: PaymentAmounts, totalPaisa: Paisa): void {
  if (!Number.isSafeInteger(payment.amountPaisa) || payment.amountPaisa <= 0) {
    throw new RuleError('paymentAmountInvalid', 'A payment must be more than zero');
  }
  if (payment.amountPaisa > totalPaisa) {
    throw new RuleError('paymentTooLarge', 'A payment cannot be more than the order total');
  }
  if (payment.method === 'cash') {
    if (payment.tenderedPaisa === null || payment.tenderedPaisa < payment.amountPaisa) {
      throw new RuleError('cashTooLow', 'The cash received is less than the payment');
    }
  } else if (payment.tenderedPaisa !== null) {
    throw new RuleError('tenderedNotCash', 'Cash received is only for cash payments');
  }
}
