import type { OrderLinePayload, OrderType } from '@ruby/contracts';
import { detailsOf, duplicateText, typeAndTable } from './orderWords.ts';
import { centred, optional, words, type Paper, type PaperPart } from './paper.ts';
import { cleanText } from './printText.ts';

export interface TicketLine {
  /** Null on the first ticket of an order. Later tickets show only what changed (PRN-25). */
  readonly change: 'add' | 'cancel' | null;
  readonly quantity: number;
  readonly name: string;
  readonly details: string;
}

export interface TicketInput {
  readonly orderNumber: string;
  readonly orderType: OrderType;
  readonly tableName: string | null;
  readonly sentAt: string;
  readonly lines: readonly TicketLine[];
  readonly copyNumber: number;
}

export const firstTicketLines = (lines: readonly OrderLinePayload[]): TicketLine[] =>
  lines.map((line) => ({ change: null, quantity: line.quantity, name: line.itemName, details: detailsOf(line) }));

/** What the cook must add or stop. A new price alone changes nothing in the kitchen. */
export function changedTicketLines(
  before: readonly OrderLinePayload[],
  after: readonly OrderLinePayload[],
): TicketLine[] {
  const dishes = new Map<string, { readonly name: string; readonly details: string; difference: number }>();
  const count = (line: OrderLinePayload, quantity: number): void => {
    const details = detailsOf(line);
    const key = JSON.stringify([line.itemName, details]);
    const dish = dishes.get(key) ?? { name: line.itemName, details, difference: 0 };
    dish.difference += quantity;
    dishes.set(key, dish);
  };
  for (const line of before) count(line, -line.quantity);
  for (const line of after) count(line, line.quantity);
  return [...dishes.values()]
    .filter(({ difference }) => difference !== 0)
    .map(({ name, details, difference }) => ({
      change: difference > 0 ? 'add' : 'cancel',
      quantity: Math.abs(difference),
      name,
      details,
    }));
}

/** Large words for the cook, without prices (PRN-23). */
export function kitchenPaper(ticket: TicketInput): Paper {
  const isChange = ticket.lines.some(({ change }) => change !== null);
  const banner = (text: string): PaperPart => centred(text, { isBold: true, size: 'tall' });
  return [
    centred('KITCHEN: NOT A RECEIPT', { isBold: true }),
    ...optional(duplicateText(ticket.copyNumber), banner),
    ...optional(isChange ? 'CHANGED ORDER' : '', banner),
    words(ticket.orderNumber, { size: 'large', isBold: true }),
    words(cleanText(typeAndTable(ticket)), { size: 'tall', isBold: true }),
    words(cleanText(ticket.sentAt)),
    { kind: 'line' },
    ...ticket.lines.flatMap(dishParts),
    { kind: 'line' },
  ];
}

function dishParts({ change, quantity, name, details }: TicketLine): PaperPart[] {
  const sign = change === null ? '' : `${change.toUpperCase()} `;
  return [
    words(cleanText(`${sign}${quantity} x ${name}`), { size: 'large', isBold: true }),
    ...optional(cleanText(details), (text) => words(text, { size: 'tall' })),
    { kind: 'space' },
  ];
}
