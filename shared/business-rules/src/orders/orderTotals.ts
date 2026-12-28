import { addPaisa, toPaisa, type Paisa } from '../money/paisa.ts';
import { RuleError } from '../ruleError.ts';

export interface OrderLineAmounts {
  readonly unitPricePaisa: Paisa;
  readonly quantity: number;
  readonly discountPaisa: Paisa;
}

export interface OrderAmounts {
  readonly lines: readonly OrderLineAmounts[];
  readonly discountPaisa: Paisa;
  readonly chargesPaisa: Paisa;
  /** Worked out by the tax rules once the owner confirms them (docs/rules/13-tax.md). */
  readonly taxPaisa: Paisa;
}

export interface OrderTotals {
  readonly linesPaisa: Paisa;
  readonly discountPaisa: Paisa;
  readonly chargesPaisa: Paisa;
  readonly taxPaisa: Paisa;
  readonly totalPaisa: Paisa;
}

const maximumQuantity = 999;
/** Keeps the largest possible order inside one 256 KB sync request. */
export const maximumOrderLines = 100;

export function calculateLineTotal(line: OrderLineAmounts): Paisa {
  if (!Number.isInteger(line.quantity) || line.quantity < 1 || line.quantity > maximumQuantity) {
    throw new RuleError('quantityInvalid', `Quantity must be a whole number from 1 to ${maximumQuantity}`);
  }
  requireNotNegative('unitPriceInvalid', 'Unit price', line.unitPricePaisa);
  requireNotNegative('lineDiscountInvalid', 'Line discount', line.discountPaisa);
  const beforeDiscount = toPaisa(line.unitPricePaisa * line.quantity);
  if (line.discountPaisa > beforeDiscount) {
    throw new RuleError('lineDiscountTooLarge', 'A line discount cannot be more than the line');
  }
  return toPaisa(beforeDiscount - line.discountPaisa);
}

/** The only place an order total is worked out. */
export function calculateOrderTotals(order: OrderAmounts): OrderTotals {
  if (order.lines.length === 0) throw new RuleError('orderEmpty', 'An order needs at least one item');
  if (order.lines.length > maximumOrderLines) {
    throw new RuleError('orderTooLong', `An order can have at most ${maximumOrderLines} lines`);
  }
  requireNotNegative('orderDiscountInvalid', 'Order discount', order.discountPaisa);
  requireNotNegative('chargesInvalid', 'Charges', order.chargesPaisa);
  requireNotNegative('taxInvalid', 'Tax', order.taxPaisa);

  const linesPaisa = addPaisa(...order.lines.map(calculateLineTotal));
  if (order.discountPaisa > linesPaisa) {
    throw new RuleError('orderDiscountTooLarge', 'An order discount cannot be more than its items');
  }
  const totalPaisa = toPaisa(linesPaisa - order.discountPaisa + order.chargesPaisa + order.taxPaisa);
  if (totalPaisa === 0) {
    throw new RuleError('orderTotalZero', 'An order cannot have a total of zero');
  }
  return {
    linesPaisa,
    discountPaisa: order.discountPaisa,
    chargesPaisa: order.chargesPaisa,
    taxPaisa: order.taxPaisa,
    totalPaisa,
  };
}

function requireNotNegative(code: string, name: string, amount: Paisa): void {
  if (toPaisa(amount) < 0) throw new RuleError(code, `${name} cannot be negative`);
}
