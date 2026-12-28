import {
  businessDate,
  calculateOrderTotals,
  checkPermission,
  createUuidV7,
  formatOrderNumber,
  formatRupees,
  RuleError,
  type Paisa,
} from '@ruby/business-rules';
import { syncSchemaVersion, type OrderCreatedPayload, type SyncEntry } from '@ruby/contracts';
import {
  findActiveStaff,
  findOpenShift,
  findSavedOrder,
  insertActivity,
  insertOrder,
  insertOrderLine,
  insertPayment,
  insertPrintJob,
  insertSyncEntry,
  inTransaction,
  readDevice,
  readPrinterChoices,
  takeOrderNumber,
  takeSyncSequence,
  type PrintDocument,
  type SqliteDatabase,
} from '@ruby/desktop-database';
import { checkEntry } from './checkEntry.ts';
import { checkNewOrder, checksumOf, type NewOrderRequest } from './newOrderRequest.ts';

export interface SaveOrderResult {
  readonly orderNumber: string;
  readonly totalPaisa: Paisa;
  /** True when this exact order was already saved, for example after a second tap on Pay. */
  readonly alreadySaved: boolean;
}

/**
 * Saves a new order with its items, payment, activity, print jobs and sync entry.
 * All of it is saved or none of it. When this returns, the order is safely on the disk.
 */
export function saveNewOrder(
  database: SqliteDatabase,
  request: NewOrderRequest,
  staffId: string,
  now: Date,
): SaveOrderResult {
  const totals = calculateOrderTotals(request);
  checkNewOrder(request, totals.totalPaisa);
  const requestChecksum = checksumOf(request);

  return inTransaction(database, () => {
    const saved = findSavedOrder(database, request.orderId);
    if (saved) {
      if (saved.requestChecksum !== requestChecksum) {
        throw new RuleError('orderIdReused', 'This order was already saved with different details');
      }
      return { orderNumber: saved.orderNumber, totalPaisa: saved.totalPaisa, alreadySaved: true };
    }

    requirePermission(database, staffId, request.payment !== null);
    const device = readDevice(database);
    const createdAt = now.toISOString();
    const orderDate = businessDate(now, device.dayEndMinutes);
    const payload: OrderCreatedPayload = {
      orderNumber: formatOrderNumber(device.numberSeries, takeOrderNumber(database, device.numberSeries, orderDate)),
      businessDate: orderDate,
      orderType: request.orderType,
      stage: request.stage,
      tableName: request.tableName,
      customerName: request.customerName,
      customerPhone: request.customerPhone,
      deliveryAddress: request.deliveryAddress,
      lines: request.lines,
      totals,
      payment: request.payment,
    };

    const entry: SyncEntry = {
      mutationId: createUuidV7(now),
      deviceId: device.deviceId,
      sequence: takeSyncSequence(database),
      schemaVersion: syncSchemaVersion,
      kind: 'orderCreated',
      recordId: request.orderId,
      staffId,
      occurredAt: createdAt,
      payload,
    };
    checkEntry(entry);

    insertOrder(database, {
      ...payload,
      orderId: request.orderId,
      requestChecksum,
      staffId,
      createdAt,
      sourceDeviceId: null,
    });
    request.lines.forEach((line, index) => insertOrderLine(database, request.orderId, index + 1, line));
    if (request.payment) {
      const shiftId = findOpenShift(database)?.shiftId ?? null;
      insertPayment(database, request.orderId, request.payment, staffId, createdAt, shiftId);
    }
    insertActivity(database, {
      activityId: createUuidV7(now),
      action: 'orderCreated',
      recordId: request.orderId,
      staffId,
      happenedAt: createdAt,
      detail: `${payload.orderNumber}, ${formatRupees(totals.totalPaisa)}, ${request.payment ? 'paid' : 'not paid'}`,
    });
    for (const document of documentsFor(database, request, totals.totalPaisa)) {
      insertPrintJob(database, { printJobId: createUuidV7(now), orderId: request.orderId, document, createdAt });
    }
    insertSyncEntry(database, entry);
    return { orderNumber: payload.orderNumber, totalPaisa: totals.totalPaisa, alreadySaved: false };
  });
}

function requirePermission(database: SqliteDatabase, staffId: string, takesPayment: boolean): void {
  const staff = findActiveStaff(database, staffId);
  const allowed =
    staff !== undefined &&
    checkPermission(staff.role, 'createOrder') === 'allowed' &&
    (!takesPayment || checkPermission(staff.role, 'takePayment') === 'allowed');
  if (!allowed) throw new RuleError('staffNotAllowed', 'This staff member cannot save the order');
}

/** The kitchen gets a ticket when the order is sent. A receipt is only for a fully paid order. */
function documentsFor(database: SqliteDatabase, request: NewOrderRequest, totalPaisa: Paisa): PrintDocument[] {
  const choices = readPrinterChoices(database);
  const documents: PrintDocument[] = [];
  if (choices.printsKitchenTicket && request.stage === 'kitchen') documents.push('kitchen_ticket');
  if (choices.printsReceipt && request.payment?.amountPaisa === totalPaisa) documents.push('receipt');
  return documents;
}
