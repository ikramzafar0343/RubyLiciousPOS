import {
  calculateLineTotal,
  calculateOrderTotals,
  formatRupees,
  RuleError,
  toPaisa,
  type OrderStage,
  type Paisa,
} from '@ruby/business-rules';
import type { OrderLinePayload, OrderType, PaymentMethod } from '@ruby/contracts';
import { detailsOf, duplicateText, typeAndTable } from './orderWords.ts';
import { centred, optional, words, type Paper, type PaperPart } from './paper.ts';
import { cleanText } from './printText.ts';

/** The fixed words of the restaurant. An empty one is left out. */
export interface ReceiptHeading {
  readonly name: string;
  readonly tagline: string;
  readonly address: string;
  readonly phone: string;
  readonly instagram: string;
  readonly message: string;
}

export interface ReceiptPayment {
  readonly method: PaymentMethod;
  readonly amountPaisa: Paisa;
  readonly tenderedPaisa: Paisa | null;
}

/** An order as it is saved. A receipt is never made from the screen (PRN-21). */
export interface ReceiptOrder {
  readonly orderNumber: string;
  readonly orderType: OrderType;
  readonly stage: OrderStage;
  readonly tableName: string | null;
  readonly customerPhone: string | null;
  readonly deliveryAddress: string | null;
  readonly lines: readonly OrderLinePayload[];
  readonly discountPaisa: Paisa;
  readonly chargesPaisa: Paisa;
  readonly taxPaisa: Paisa;
  readonly totalPaisa: Paisa;
  readonly keptPaisa: Paisa;
  readonly refundedPaisa: Paisa;
  readonly staffName: string;
  readonly payments: readonly ReceiptPayment[];
}

export interface ReceiptInput {
  readonly heading: ReceiptHeading;
  readonly order: ReceiptOrder;
  /** The date and time of the order, in the restaurant's own time. */
  readonly orderedAt: string;
  readonly copyNumber: number;
}

const methodNames: Readonly<Record<ReceiptPayment['method'], string>> = {
  cash: 'Cash',
  card: 'Card',
  wallet: 'Wallet',
  bank_transfer: 'Bank transfer',
};

/**
 * The customer's paper. An order that is not fully paid gets an unpaid bill instead of a receipt (PRN-24). There is no
 * fiscal number, QR code or word about paid tax, because no tax authority has confirmed anything (TAX-02).
 */
export function receiptPaper({ heading, order, orderedAt, copyNumber }: ReceiptInput): Paper {
  checkSum(order);
  const warning = warningOf(order);
  const banner = (text: string): PaperPart => centred(text, { isBold: true, size: 'tall' });
  const quiet = (text: string): PaperPart => centred(cleanText(text));
  return [
    { kind: 'logo' },
    centred(cleanText(heading.name), { size: 'large', isBold: true }),
    ...optional(heading.tagline, quiet),
    ...optional(heading.address, quiet),
    ...optional(heading.phone, quiet),
    ...optional(duplicateText(copyNumber), banner),
    ...optional(warning, banner),
    { kind: 'line' },
    words(order.orderNumber, { size: 'large', isBold: true }),
    words(cleanText(typeAndTable(order))),
    ...optional(order.deliveryAddress ?? '', (text) => words(cleanText(text))),
    ...optional(order.orderType === 'delivery' ? (order.customerPhone ?? '') : '', (text) => words(cleanText(text))),
    words(cleanText(orderedAt)),
    words(cleanText(`Served by ${order.staffName}`)),
    { kind: 'line' },
    ...order.lines.map(orderLine),
    { kind: 'line' },
    ...sumParts(order),
    ...moneyParts(order),
    ...optional(warning, banner),
    { kind: 'space' },
    ...optional(heading.message, quiet),
    ...optional(heading.instagram, quiet),
  ];
}

function warningOf(order: ReceiptOrder): string {
  if (order.stage === 'cancelled') return 'CANCELLED: NOT A RECEIPT';
  return order.keptPaisa < order.totalPaisa ? 'UNPAID: NOT A RECEIPT' : '';
}

/** A paper whose lines do not add up to its total is never printed (PRN-20). */
function checkSum(order: ReceiptOrder): void {
  if (calculateOrderTotals(order).totalPaisa !== order.totalPaisa) {
    throw new RuleError('totalDoesNotMatch', 'The items of this order do not add up to its total');
  }
}

/** "1,350" in the list of items. The totals below say "Rs". */
const plainAmount = (amount: Paisa): string => formatRupees(amount).replace('Rs ', '');

const amountPart = (text: string, amount: string, isBold = false): PaperPart => ({
  kind: 'amount',
  text,
  amount,
  size: 'normal',
  isBold,
});

function orderLine(line: OrderLinePayload): PaperPart {
  const details = detailsOf(line);
  const text = `${line.quantity} x ${line.itemName}${details === '' ? '' : `, ${details}`}`;
  return amountPart(cleanText(text), plainAmount(calculateLineTotal(line)));
}

function sumParts(order: ReceiptOrder): PaperPart[] {
  const extras: ReadonlyArray<readonly [string, Paisa, string]> = [
    ['Discount', order.discountPaisa, '-'],
    ['Charges', order.chargesPaisa, ''],
    ['Tax', order.taxPaisa, ''],
  ];
  return [
    ...extras
      .filter(([, amount]) => amount !== 0)
      .map(([name, amount, sign]) => amountPart(name, `${sign}${plainAmount(amount)}`)),
    { kind: 'amount', text: 'TOTAL', amount: formatRupees(order.totalPaisa), size: 'tall', isBold: true },
  ];
}

function moneyParts(order: ReceiptOrder): PaperPart[] {
  const parts: PaperPart[] = [];
  for (const { method, amountPaisa, tenderedPaisa } of order.payments) {
    const given = tenderedPaisa ?? amountPaisa;
    parts.push(amountPart(methodNames[method], formatRupees(given)));
    if (given > amountPaisa) parts.push(amountPart('Change', formatRupees(toPaisa(given - amountPaisa))));
  }
  if (order.refundedPaisa > 0) parts.push(amountPart('Given back', formatRupees(order.refundedPaisa)));
  if (order.stage === 'cancelled') return parts;
  const due = toPaisa(order.totalPaisa - order.keptPaisa);
  parts.push(due > 0 ? amountPart('To pay', formatRupees(due), true) : words('Paid', { isBold: true }));
  return parts;
}
