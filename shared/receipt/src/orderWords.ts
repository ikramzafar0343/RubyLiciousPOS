import type { OrderType } from '@ruby/contracts';

const typeNames: Readonly<Record<OrderType, string>> = {
  dine_in: 'Dine in',
  takeaway: 'Takeaway',
  delivery: 'Delivery',
};

/** Such as "Dine in, table 4". */
export function typeAndTable(order: { readonly orderType: OrderType; readonly tableName: string | null }): string {
  const name = typeNames[order.orderType];
  return order.tableName === null ? name : `${name}, table ${order.tableName}`;
}

/** The second and later prints of one paper say so (PRN-05). */
export const duplicateText = (copyNumber: number): string => (copyNumber > 1 ? `DUPLICATE, COPY ${copyNumber}` : '');

/** The size and the sauce, such as "Large, Chipotle sauce". */
export const detailsOf = (line: { readonly sizeName: string | null; readonly note: string | null }): string =>
  [line.sizeName, line.note].filter((part) => part !== null).join(', ');
