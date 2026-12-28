import { calculateOrderTotals, createUuidV7, toPaisa, type OrderStage, type Paisa } from '@ruby/business-rules';
import type { OrderType } from '@ruby/contracts';
import { customerOf, plainLines, toCartLines, type CartLine } from './cart.ts';
import type { OrderChangeRequest } from './orderChangeRequest.ts';
import { placeOf } from './orderText.ts';
import type { MenuItem, OrderView } from './views.ts';

const newId = (): string => createUuidV7(new Date());

/** The order exactly as it is saved, as a change that changes nothing yet. */
export function unchanged(order: OrderView): OrderChangeRequest {
  return {
    changeId: newId(),
    orderId: order.orderId,
    version: order.version,
    stage: order.stage,
    orderType: order.orderType,
    tableName: order.tableName,
    customerPhone: order.customerPhone,
    deliveryAddress: order.deliveryAddress,
    lines: order.lines,
    payment: null,
    refund: null,
    isDeleted: false,
    isReviewed: false,
    reason: null,
  };
}

/** Gives back all the money that was kept, or null when there is none. */
const refundOf = (amountPaisa: Paisa): OrderChangeRequest['refund'] =>
  amountPaisa > 0 ? { refundId: newId(), amountPaisa } : null;

export const cancelling = (order: OrderView, reason: string): OrderChangeRequest => ({
  ...unchanged(order),
  stage: 'cancelled',
  refund: refundOf(order.keptPaisa),
  reason,
});

/** A manager looked at an order in "Needs review" and found it right. */
export const accepting = (order: OrderView): OrderChangeRequest => ({ ...unchanged(order), isReviewed: true });

/** Money above the total, or all money of a cancelled order. */
export const extraMoney = (order: OrderView): Paisa =>
  toPaisa(Math.max(0, order.keptPaisa - (order.stage === 'cancelled' ? 0 : order.totalPaisa)));

export const givingBackExtra = (order: OrderView, reason: string): OrderChangeRequest => ({
  ...unchanged(order),
  refund: refundOf(extraMoney(order)),
  reason,
});

export const deleting = (order: OrderView, reason: string): OrderChangeRequest => ({
  ...unchanged(order),
  refund: refundOf(order.keptPaisa),
  isDeleted: true,
  reason,
});

/** What a person is changing in the edit panel. The IDs stay the same when saving is tried again. */
export interface OrderDraft {
  readonly changeId: string;
  readonly moneyId: string;
  readonly orderType: OrderType;
  readonly stage: OrderStage;
  readonly isPaid: boolean;
  readonly place: string;
  readonly phone: string;
  readonly lines: readonly CartLine[];
  readonly reason: string;
}

export function draftOf(order: OrderView, find: (menuItemId: string) => MenuItem | undefined): OrderDraft {
  return {
    changeId: newId(),
    moneyId: newId(),
    orderType: order.orderType,
    stage: order.stage,
    isPaid: order.keptPaisa >= order.totalPaisa,
    place: placeOf(order),
    phone: order.customerPhone ?? '',
    lines: toCartLines(order, find),
    reason: '',
  };
}

export interface DraftMoney {
  readonly totalPaisa: Paisa;
  /** More than zero: take this from the customer. Less than zero: give it back. */
  readonly differencePaisa: Paisa;
}

/** Null while the order has no items. */
export function moneyOf(order: OrderView, draft: OrderDraft): DraftMoney | null {
  if (draft.lines.length === 0) return null;
  const { discountPaisa, chargesPaisa, taxPaisa } = order;
  const { totalPaisa } = calculateOrderTotals({ lines: draft.lines, discountPaisa, chargesPaisa, taxPaisa });
  const wanted = draft.isPaid && draft.stage !== 'cancelled' ? totalPaisa : 0;
  return { totalPaisa, differencePaisa: toPaisa(wanted - order.keptPaisa) };
}

export function toChange(order: OrderView, draft: OrderDraft, { differencePaisa }: DraftMoney): OrderChangeRequest {
  const wanted: OrderChangeRequest = {
    ...unchanged(order),
    changeId: draft.changeId,
    stage: draft.stage,
    reason: draft.reason.trim() || null,
    refund: differencePaisa < 0 ? { refundId: draft.moneyId, amountPaisa: toPaisa(Math.abs(differencePaisa)) } : null,
    payment:
      differencePaisa > 0
        ? {
            paymentId: draft.moneyId,
            method: 'cash',
            amountPaisa: differencePaisa,
            tenderedPaisa: differencePaisa,
            reference: null,
          }
        : null,
  };
  // A cancelled order keeps its items and details as they were.
  if (draft.stage === 'cancelled') return wanted;
  return { ...wanted, ...customerOf(draft.orderType, draft.phone, draft.place), lines: plainLines(draft.lines) };
}

const textOf = ({ lines }: Pick<OrderView, 'lines'>): string => JSON.stringify(plainLines(lines));

function areDetailsChanged(order: OrderView, change: OrderChangeRequest): boolean {
  const keys = ['orderType', 'tableName', 'customerPhone', 'deliveryAddress'] as const;
  return keys.some((key) => order[key] !== change[key]) || textOf(order) !== textOf(change);
}

export const isAnythingChanged = (order: OrderView, change: OrderChangeRequest): boolean =>
  order.stage !== change.stage || change.payment !== null || change.refund !== null || areDetailsChanged(order, change);

/** Money that goes back, a cancelled order and a change of a paid order always need a reason. */
export const needsReason = (order: OrderView, change: OrderChangeRequest): boolean =>
  change.stage === 'cancelled' || change.refund !== null || (order.keptPaisa > 0 && areDetailsChanged(order, change));

/** Only the details of an unpaid order can be put back. Money and stages never go backwards. */
export const canUndo = (order: OrderView, change: OrderChangeRequest): boolean =>
  order.stage === change.stage && order.keptPaisa === 0 && change.payment === null;

export const undoing = (before: OrderView, now: OrderView): OrderChangeRequest => ({
  ...unchanged(before),
  version: now.version,
  stage: now.stage,
});
