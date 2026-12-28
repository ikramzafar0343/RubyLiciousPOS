import { canonicalJson, type OrderSnapshot } from '@ruby/contracts';
import type { OrderRecord } from '../connection/records.ts';
import type { Transaction } from '../connection/transaction.ts';
import { putOrder } from './orders.ts';
import { isRefusedByCloud } from './outbox.ts';

/**
 * Makes one order look as it does in the cloud. Money is only ever added. The local version goes up only for a
 * real difference, so a person's open screen stays valid otherwise. The counter does the same (applyOrder).
 */
export async function applyOrder(tables: Transaction, order: OrderSnapshot, ownDeviceId: string): Promise<void> {
  const saved = await tables.get('orders', order.orderId);
  if (!saved) return putOrder(tables, toRecord(order, ownDeviceId));

  // An entry about this order waits for a person, and the cloud does not know what it says. Both stay as they are.
  const isDisputed = await isRefusedByCloud(tables, order.orderId);
  const isDifferent = !isDisputed && contentOf(saved, saved.isHidden) !== contentOf(order, order.isDeleted);
  const paid = new Set(saved.payments.map(({ paymentId }) => paymentId));
  const givenBack = new Set(saved.refunds.map(({ refundId }) => refundId));
  await putOrder(tables, {
    ...saved,
    ...(isDifferent ? { ...detailsOf(order), version: saved.version + 1 } : {}),
    payments: [...saved.payments, ...fromElsewhere(order.payments.filter(({ paymentId }) => !paid.has(paymentId)))],
    refunds: [...saved.refunds, ...fromElsewhere(order.refunds.filter(({ refundId }) => !givenBack.has(refundId)))],
    cloudVersion: order.version,
    reviewReason: order.reviewReason,
    isHidden: isDisputed ? saved.isHidden : order.isDeleted,
    editedAt: order.editedAt ?? saved.editedAt,
  });
}

const fromElsewhere = <Money>(money: readonly Money[]): Array<Money & { shiftId: null }> =>
  money.map((one) => ({ ...one, shiftId: null }));

const detailsOf = (order: OrderSnapshot) => ({
  stage: order.stage,
  orderType: order.orderType,
  tableName: order.tableName,
  customerPhone: order.customerPhone,
  deliveryAddress: order.deliveryAddress,
  totals: order.totals,
  lines: order.lines,
});

function contentOf(order: ReturnType<typeof detailsOf>, isDeleted: boolean): string {
  const { stage, orderType, tableName, customerPhone, deliveryAddress, totals, lines } = order;
  return canonicalJson({ stage, orderType, tableName, customerPhone, deliveryAddress, totals, lines, isDeleted });
}

function toRecord(order: OrderSnapshot, ownDeviceId: string): OrderRecord {
  return {
    ...detailsOf(order),
    orderId: order.orderId,
    orderNumber: order.orderNumber,
    businessDate: order.businessDate,
    customerName: order.customerName,
    requestChecksum: null,
    sourceDeviceId: order.deviceId === ownDeviceId ? null : order.deviceId,
    createdBy: order.createdBy,
    createdAt: order.createdAt,
    payments: fromElsewhere(order.payments),
    refunds: fromElsewhere(order.refunds),
    version: 1,
    cloudVersion: order.version,
    editedAt: order.editedAt,
    isHidden: order.isDeleted,
    reviewReason: order.reviewReason,
  };
}
