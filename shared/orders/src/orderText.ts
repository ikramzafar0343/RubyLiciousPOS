import type { OrderLinePayload, OrderType } from '@ruby/contracts';
import { toPaisa, type Paisa } from '@ruby/business-rules';
import type { OrderView } from './views.ts';

/** What the payment badge of an order says. */
export type PaymentLook = 'paid' | 'unpaid' | 'partlyPaid' | 'refunded' | 'notCharged';

export const orderTypeNames: Readonly<Record<OrderType, string>> = {
  dine_in: 'Dine in',
  takeaway: 'Takeaway',
  delivery: 'Delivery',
};
export const orderTypeList: readonly OrderType[] = ['dine_in', 'takeaway', 'delivery'];

/** Null for a takeaway order, which has no place. */
export const placeLabel = (orderType: OrderType): string | null =>
  ({ dine_in: 'Table number', takeaway: null, delivery: 'Delivery address' })[orderType];
export const placeLimit = (orderType: OrderType): number => (orderType === 'dine_in' ? 20 : 300);

/** The size and the sauce, such as "Large, Chipotle sauce". */
export const lineDetails = ({ sizeName, note }: Pick<OrderLinePayload, 'sizeName' | 'note'>): string =>
  [sizeName, note].filter((part) => part !== null).join(', ');

export function lineText(line: OrderLinePayload): string {
  const details = lineDetails(line);
  return `${line.quantity} x ${line.itemName}${details === '' ? '' : `, ${details}`}`;
}

export const placeOf = (order: OrderView): string => order.tableName ?? order.deliveryAddress ?? '';

export function typeAndPlace(order: OrderView): string {
  const place = placeOf(order);
  const type = orderTypeNames[order.orderType];
  if (place === '') return type;
  return order.orderType === 'dine_in' ? `${type}, table ${place}` : `${type}, ${place}`;
}

/** What the money of an order looks like. It always comes from the saved payments and refunds. */
export function paymentLook(order: OrderView): PaymentLook {
  if (order.stage === 'cancelled') return order.refundedPaisa > 0 ? 'refunded' : 'notCharged';
  if (order.keptPaisa >= order.totalPaisa) return 'paid';
  if (order.keptPaisa > 0) return 'partlyPaid';
  return 'unpaid';
}

export const dueOfOrder = (order: OrderView): Paisa => toPaisa(Math.max(0, order.totalPaisa - order.keptPaisa));
