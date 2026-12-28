import { mergeStage, type OrderStage } from '@ruby/business-rules';
import type { OrderChangedPayload } from '@ruby/contracts';

/** The order in the cloud before a change arrives. */
export interface OrderState {
  readonly version: number;
  readonly stage: OrderStage;
  readonly isDeleted: boolean;
  readonly totalPaisa: number;
  /** Money received less money given back. */
  readonly keptPaisa: number;
  readonly detailsVersion: number;
  readonly detailsDeviceId: string;
  readonly reviewReason: string | null;
  readonly reviewVersion: number | null;
}

export interface MergedOrder {
  readonly stage: OrderStage;
  readonly isDeleted: boolean;
  /** False when another device changed the items first. This edit then stays a suggestion in its sync entry. */
  readonly areDetailsUsed: boolean;
  readonly reviewReason: string | null;
}

const moneyReasons = ['refundedTooMuch', 'paidAndCancelled', 'overpaid', 'partlyPaid'];

/**
 * Settles two devices changing one order, by the table in docs/rules/07. Money that was really taken or given back
 * always counts. What a rule cannot settle is left as it was, and a person must look at the order.
 */
export function mergeOrderChange(order: OrderState, change: OrderChangedPayload, deviceId: string): MergedOrder {
  const { stage, isDisputed } = mergeStage(order.stage, change.stage ?? order.stage);
  const isDeleted = order.isDeleted || change.isDeleted;
  const isEditedElsewhere = order.detailsVersion > change.seenVersion && order.detailsDeviceId !== deviceId;
  const wasClosed = order.stage === 'cancelled' || order.isDeleted;
  const areDetailsUsed = change.details !== null && !isEditedElsewhere && !wasClosed;

  const hasSeenReview = order.reviewVersion !== null && change.seenVersion >= order.reviewVersion;
  const isMoneyReason = order.reviewReason !== null && moneyReasons.includes(order.reviewReason);
  const findReason = (): string | null => {
    if (isDisputed) return 'cancelledAndCompleted';
    if (change.details !== null && !areDetailsUsed) return 'editedOnBoth';
    if (change.change === 'reviewed' && hasSeenReview) return null;
    if (order.reviewReason !== null && !isMoneyReason && !hasSeenReview) return order.reviewReason;
    const isMoneyTouched =
      change.payment !== null || change.refund !== null || areDetailsUsed || change.stage === 'cancelled' || isDeleted;
    if (!isMoneyTouched && !isMoneyReason) return null;
    return findMoneyReason({
      isClosed: stage === 'cancelled' || isDeleted,
      totalPaisa: areDetailsUsed ? change.details.totals.totalPaisa : order.totalPaisa,
      keptPaisa: order.keptPaisa + (change.payment?.amountPaisa ?? 0) - (change.refund?.amountPaisa ?? 0),
    });
  };
  const reviewReason = findReason();
  // An order that a person must look at is never hidden.
  return { stage, isDeleted: isDeleted && reviewReason === null, areDetailsUsed, reviewReason };
}

function findMoneyReason(order: { isClosed: boolean; totalPaisa: number; keptPaisa: number }): string | null {
  if (order.keptPaisa < 0) return 'refundedTooMuch';
  if (order.isClosed) return order.keptPaisa > 0 ? 'paidAndCancelled' : null;
  if (order.keptPaisa > order.totalPaisa) return 'overpaid';
  return order.keptPaisa > 0 && order.keptPaisa < order.totalPaisa ? 'partlyPaid' : null;
}
