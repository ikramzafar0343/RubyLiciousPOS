import type { StaffAction } from '../permissions/permissions.ts';

export interface OrderChangeParts {
  readonly hasRefund: boolean;
  /** The order is cancelled or deleted by this change. */
  readonly isClosing: boolean;
  readonly areDetailsChanged: boolean;
  /** The order held money before this change. */
  readonly wasPaid: boolean;
  /** Says that an order in "Needs review" is right. */
  readonly isReview: boolean;
  readonly hasPayment: boolean;
}

export type OrderChangeAction = Extract<
  StaffAction,
  'createOrder' | 'takePayment' | 'editUnpaidOrder' | 'changePaidOrder' | 'cancelOrder' | 'refund'
>;

/** The one permission a change needs, the strictest first. The counter and the cloud both ask this. */
export function orderChangeAction(parts: OrderChangeParts): OrderChangeAction {
  if (parts.hasRefund) return 'refund';
  if (parts.isClosing) return 'cancelOrder';
  if (parts.isReview) return 'changePaidOrder';
  if (parts.areDetailsChanged) return parts.wasPaid ? 'changePaidOrder' : 'editUnpaidOrder';
  return parts.hasPayment ? 'takePayment' : 'createOrder';
}
