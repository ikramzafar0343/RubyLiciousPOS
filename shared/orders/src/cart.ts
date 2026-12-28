import {
  calculateOrderTotals,
  createUuidV7,
  maximumOrderLines,
  sizeNames,
  toPaisa,
  type OrderStage,
  type OrderTotals,
  type Paisa,
} from '@ruby/business-rules';
import type { OrderLinePayload, OrderType, PaymentPayload } from '@ruby/contracts';
import type { NewOrderRequest } from './newOrderRequest.ts';
import type { OrderChangeRequest } from './orderChangeRequest.ts';
import type { MenuItem, OrderView } from './views.ts';

export interface CartLine extends OrderLinePayload {
  readonly picture: string | null;
  /** The sauces to choose from. Empty for most dishes. */
  readonly sauces: readonly string[];
}

/** The saved order that is open in the cart, as it was when it was opened. */
type OpenedOrder = Pick<
  OrderView,
  'orderNumber' | 'stage' | 'version' | 'discountPaisa' | 'chargesPaisa' | 'taxPaisa' | 'keptPaisa'
>;

/** The IDs are made with the cart and used again on every retry, so nothing is ever saved twice. */
export interface Cart {
  readonly format: 1;
  readonly orderId: string;
  readonly paymentId: string;
  readonly changeId: string;
  readonly opened: OpenedOrder | null;
  readonly orderType: OrderType;
  readonly phone: string;
  /** The table of a dine-in order or the address of a delivery. */
  readonly place: string;
  readonly lines: readonly CartLine[];
}

export const maximumQuantity = 999;
const newId = (): string => createUuidV7(new Date());
const sauceNote = (sauce: string): string => `${sauce} sauce`;

export function newCart(): Cart {
  const ids = { orderId: newId(), paymentId: newId(), changeId: newId() };
  return { format: 1, ...ids, opened: null, orderType: 'takeaway', phone: '', place: '', lines: [] };
}

/** Checks what the device kept. A cart of another app version is not used. */
export function isCart(value: unknown): value is Cart {
  if (typeof value !== 'object' || value === null) return false;
  return 'format' in value && value.format === 1 && 'lines' in value && Array.isArray(value.lines);
}

/** The items of an order that was already sent are changed on the Orders screen, not while it is being paid. */
export const areLinesLocked = (cart: Cart): boolean => cart.opened !== null && cart.opened.stage !== 'held';

export function newLine(item: MenuItem, sizeIndex: number): CartLine | null {
  const unitPricePaisa = item.prices[sizeIndex] ?? null;
  if (unitPricePaisa === null) return null;
  return {
    lineId: newId(),
    menuItemId: item.menuItemId,
    itemName: item.name,
    sizeName: sizeNames[item.sizeSet][sizeIndex] ?? null,
    unitPricePaisa,
    quantity: 1,
    discountPaisa: toPaisa(0),
    note: item.sauces[0] === undefined ? null : sauceNote(item.sauces[0]),
    picture: item.picture,
    sauces: item.sauces,
  };
}

/** One more of a dish that is already there, or a new line. Returns the same lines when the order is full. */
export function addLine(lines: readonly CartLine[], line: CartLine): readonly CartLine[] {
  const isSame = (other: CartLine): boolean =>
    other.menuItemId === line.menuItemId &&
    other.sizeName === line.sizeName &&
    other.note === line.note &&
    other.unitPricePaisa === line.unitPricePaisa;
  const same = lines.find(isSame);
  if (same) return changeQuantity(lines, same.lineId, 1);
  return lines.length >= maximumOrderLines ? lines : [...lines, line];
}

/** The last one less removes the line. */
export function changeQuantity(lines: readonly CartLine[], lineId: string, change: number): readonly CartLine[] {
  return lines
    .map((line) =>
      line.lineId === lineId ? { ...line, quantity: Math.min(maximumQuantity, line.quantity + change) } : line,
    )
    .filter((line) => line.quantity > 0);
}

export function chooseNextSauce(lines: readonly CartLine[], lineId: string): readonly CartLine[] {
  return lines.map((line) => {
    if (line.lineId !== lineId || line.sauces.length === 0) return line;
    const present = line.sauces.findIndex((sauce) => sauceNote(sauce) === line.note);
    return { ...line, note: sauceNote(line.sauces[(present + 1) % line.sauces.length] ?? '') };
  });
}

const noMoney = { discountPaisa: toPaisa(0), chargesPaisa: toPaisa(0), taxPaisa: toPaisa(0) };

/** Null while there is nothing to add up. */
export function cartTotals({ lines, opened }: Cart): OrderTotals | null {
  if (lines.length === 0) return null;
  const { discountPaisa, chargesPaisa, taxPaisa } = opened ?? noMoney;
  return calculateOrderTotals({ lines, discountPaisa, chargesPaisa, taxPaisa });
}

/** What the customer still has to pay. */
export const dueOf = (cart: Cart): Paisa =>
  toPaisa(Math.max(0, (cartTotals(cart)?.totalPaisa ?? 0) - (cart.opened?.keptPaisa ?? 0)));

export const toCartLines = (order: OrderView, find: (menuItemId: string) => MenuItem | undefined): CartLine[] =>
  order.lines.map((line) => {
    const item = find(line.menuItemId);
    return { ...line, picture: item?.picture ?? null, sauces: item?.sauces ?? [] };
  });

export function openOrder(order: OrderView, find: (menuItemId: string) => MenuItem | undefined): Cart {
  const { orderNumber, stage, version, discountPaisa, chargesPaisa, taxPaisa, keptPaisa } = order;
  return {
    ...newCart(),
    orderId: order.orderId,
    opened: { orderNumber, stage, version, discountPaisa, chargesPaisa, taxPaisa, keptPaisa },
    orderType: order.orderType,
    phone: order.customerPhone ?? '',
    place: order.tableName ?? order.deliveryAddress ?? '',
    lines: toCartLines(order, find),
  };
}

export const plainLines = (lines: readonly OrderLinePayload[]): OrderLinePayload[] =>
  lines.map(({ lineId, menuItemId, itemName, sizeName, unitPricePaisa, quantity, discountPaisa, note }) => {
    return { lineId, menuItemId, itemName, sizeName, unitPricePaisa, quantity, discountPaisa, note };
  });

export const customerOf = (orderType: OrderType, phone: string, place: string) => ({
  orderType,
  tableName: orderType === 'dine_in' ? place.trim() || null : null,
  customerPhone: phone.trim() || null,
  deliveryAddress: orderType === 'delivery' ? place.trim() || null : null,
});

export const cashPayment = (cart: Cart, tenderedPaisa: Paisa): PaymentPayload => ({
  paymentId: cart.paymentId,
  method: 'cash',
  amountPaisa: dueOf(cart),
  tenderedPaisa,
  reference: null,
});

export function toNewOrder(cart: Cart, stage: 'held' | 'kitchen', payment: PaymentPayload | null): NewOrderRequest {
  return {
    orderId: cart.orderId,
    ...customerOf(cart.orderType, cart.phone, cart.place),
    stage,
    customerName: null,
    lines: plainLines(cart.lines),
    ...noMoney,
    payment,
  };
}

export function toOrderChange(
  cart: Cart,
  version: number,
  stage: OrderStage,
  payment: PaymentPayload | null,
): OrderChangeRequest {
  return {
    changeId: cart.changeId,
    orderId: cart.orderId,
    version,
    ...customerOf(cart.orderType, cart.phone, cart.place),
    stage,
    lines: plainLines(cart.lines),
    payment,
    refund: null,
    isDeleted: false,
    isReviewed: false,
    reason: null,
  };
}
