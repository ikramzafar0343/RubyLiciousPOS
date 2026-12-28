import {
  businessDate,
  calculateOrderTotals,
  checkPermission,
  formatOrderNumber,
  formatRupees,
  RuleError,
  type Paisa,
} from '@ruby/business-rules';
import {
  findActiveStaff,
  putOrder,
  readDevice,
  takeOrderNumber,
  withoutFields,
  write,
  type Transaction,
} from '@ruby/mobile-database';
import { checkNewOrder, createdPayload, type NewOrderRequest } from '@ruby/orders';
import { addToOutbox } from '../outbox/addToOutbox.ts';
import { requireShift } from '../shifts/shifts.ts';
import { logActivity } from '../staff/approval.ts';
import { checksumOf } from './checksum.ts';

export interface SaveOrderResult {
  readonly orderNumber: string;
  readonly totalPaisa: Paisa;
  /** True when this exact order was already saved, for example after a second tap on Pay. */
  readonly alreadySaved: boolean;
}

/**
 * Saves a new order with its items, payment, activity and sync entry, and empties the cart. All of it is
 * saved or none of it. When this answers, the order is safely on the phone's storage (PWA-08).
 */
export async function saveNewOrder(
  database: IDBDatabase,
  request: NewOrderRequest,
  staffId: string,
  now: Date,
): Promise<SaveOrderResult> {
  const totals = calculateOrderTotals(request);
  checkNewOrder(request, totals.totalPaisa);
  const requestChecksum = await checksumOf(request);

  return write(database, async (tables) => {
    const saved = await tables.get('orders', request.orderId);
    if (saved) {
      if (saved.requestChecksum !== requestChecksum) {
        throw new RuleError('orderIdReused', 'This order was already saved with different details');
      }
      return { orderNumber: saved.orderNumber, totalPaisa: saved.totals.totalPaisa, alreadySaved: true };
    }
    await requirePermission(tables, staffId, request.payment !== null);
    const openShift = await requireShift(tables);
    const { numberSeries, dayEndMinutes } = await readDevice(tables);
    const createdAt = now.toISOString();
    const orderDate = businessDate(now, dayEndMinutes);
    const shiftId = request.payment ? openShift.shiftId : null;
    const orderNumber = formatOrderNumber(numberSeries, await takeOrderNumber(tables, orderDate));
    const payload = createdPayload(request, { orderNumber, businessDate: orderDate, totals, shiftId });
    const { orderId } = request;

    await addToOutbox(tables, { kind: 'orderCreated', recordId: orderId, staffId, payload }, now);
    const { payment } = payload;
    await putOrder(tables, {
      // Here the money is a list, because more can be taken and given back later.
      ...withoutFields(payload, ['payment', 'shiftId']),
      orderId,
      requestChecksum,
      sourceDeviceId: null,
      createdBy: staffId,
      createdAt,
      payments: payment ? [{ ...payment, takenBy: staffId, takenAt: createdAt, shiftId }] : [],
      refunds: [],
      version: 1,
      cloudVersion: 0,
      editedAt: null,
      isHidden: false,
      reviewReason: null,
    });
    const detail = `${orderNumber}, ${formatRupees(totals.totalPaisa)}, ${payment ? 'paid' : 'not paid'}`;
    await logActivity(tables, { staffId }, 'orderCreated', orderId, detail, now);
    await tables.saveSetting('cart', null);
    return { orderNumber, totalPaisa: totals.totalPaisa, alreadySaved: false };
  });
}

async function requirePermission(tables: Transaction, staffId: string, takesPayment: boolean): Promise<void> {
  const staff = await findActiveStaff(tables, staffId);
  const allowed =
    staff !== undefined &&
    checkPermission(staff.role, 'createOrder') === 'allowed' &&
    (!takesPayment || checkPermission(staff.role, 'takePayment') === 'allowed');
  if (!allowed) throw new RuleError('staffNotAllowed', 'This staff member cannot save the order');
}
