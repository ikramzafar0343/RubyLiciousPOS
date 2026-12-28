import type { OrderSnapshot } from '@ruby/contracts';
import type { OrderRecord } from '../connection/records.ts';
import type { TableName, Transaction } from '../connection/transaction.ts';
import { findOpenShift } from './shifts.ts';

const isFinished = ({ stage }: Pick<OrderRecord, 'stage'>): boolean => stage === 'completed' || stage === 'cancelled';

/** Old and finished orders of the feed are not kept, so a new phone does not store years of customers. */
export const isTooOld = (order: OrderSnapshot, oldestDate: string): boolean =>
  order.businessDate < oldestDate && order.reviewReason === null && (order.isDeleted || isFinished(order));

/**
 * Removes finished orders from before `oldestDate`, and everything else from before `oldestTime` (PWA-28,
 * SYN-09). What the cloud does not have, what a person must look at, and money of the open shift always stay.
 */
export async function removeOldData(
  tables: Transaction,
  { oldestDate, oldestTime }: { readonly oldestDate: string; readonly oldestTime: string },
): Promise<number> {
  const openShiftId = (await findOpenShift(tables))?.shiftId;
  const oldOrders = await tables.find('orders', 'businessDate', IDBKeyRange.upperBound(oldestDate, true));
  let removed = 0;
  for (const order of oldOrders) {
    const isNeeded =
      (!isFinished(order) && !order.isHidden) ||
      order.reviewReason !== null ||
      [...order.payments, ...order.refunds].some(({ shiftId }) => shiftId !== null && shiftId === openShiftId) ||
      (await tables.count('outbox', 'waitingRecord', order.orderId)) > 0 ||
      (await tables.count('outbox', 'unseenRecord', order.orderId)) > 0;
    if (isNeeded) continue;
    await tables.remove('orders', order.orderId);
    removed += 1;
  }

  const old = IDBKeyRange.upperBound(oldestTime, true);
  for (const record of await tables.find('outbox', 'confirmedAt', old)) {
    if (!record.needsReview || record.lookedAt !== null) await tables.remove('outbox', record.sequence);
  }
  const removeBefore = async (name: TableName, index: string, keyOf: (record: never) => string): Promise<void> => {
    for (const record of await tables.find(name, index, old)) await tables.remove(name, keyOf(record as never));
  };
  await removeBefore('orderChanges', 'changedAt', ({ changeId }: { changeId: string }) => changeId);
  await removeBefore('activity', 'happenedAt', ({ activityId }: { activityId: string }) => activityId);
  await removeBefore('approvals', 'approvedAt', ({ approvalId }: { approvalId: string }) => approvalId);

  await removeBefore('prints', 'createdAt', ({ printJobId }: { printJobId: string }) => printJobId);

  const numbers = (await tables.setting('orderNumbers')) ?? {};
  const kept = Object.entries(numbers).filter(([date]) => date >= oldestDate);
  await tables.saveSetting('orderNumbers', Object.fromEntries(kept));
  return removed;
}
