import { addPaisa, toPaisa, type Paisa } from '../money/paisa.ts';
import { RuleError } from '../ruleError.ts';

export type PaymentStatus = 'unpaid' | 'partly_paid' | 'paid' | 'partly_refunded' | 'refunded';

export interface PaymentSummary {
  readonly status: PaymentStatus;
  readonly paidPaisa: Paisa;
  readonly refundedPaisa: Paisa;
  readonly duePaisa: Paisa;
  /** Two devices can both take cash for one order. The extra is shown, never hidden. */
  readonly overpaidPaisa: Paisa;
}

/** Payment status always comes from the saved payment and refund records. */
export function calculatePaymentSummary(
  totalPaisa: Paisa,
  payments: readonly Paisa[],
  refunds: readonly Paisa[],
): PaymentSummary {
  if (totalPaisa <= 0) throw new RuleError('orderTotalInvalid', 'An order total must be more than zero');
  if ([...payments, ...refunds].some((amount) => amount <= 0)) {
    throw new RuleError('paymentAmountInvalid', 'Payments and refunds must be more than zero');
  }
  const paidPaisa = addPaisa(...payments);
  const refundedPaisa = addPaisa(...refunds);
  if (refundedPaisa > paidPaisa) {
    throw new RuleError('refundTooLarge', 'Refunds cannot be more than the money received');
  }
  const keptPaisa = toPaisa(paidPaisa - refundedPaisa);
  return {
    status: decideStatus(totalPaisa, keptPaisa, refundedPaisa),
    paidPaisa,
    refundedPaisa,
    duePaisa: toPaisa(refundedPaisa > 0 ? 0 : Math.max(0, totalPaisa - keptPaisa)),
    overpaidPaisa: toPaisa(Math.max(0, keptPaisa - totalPaisa)),
  };
}

function decideStatus(total: Paisa, kept: Paisa, refunded: Paisa): PaymentStatus {
  if (kept >= total) return 'paid';
  if (refunded > 0) return kept === 0 ? 'refunded' : 'partly_refunded';
  return kept === 0 ? 'unpaid' : 'partly_paid';
}
