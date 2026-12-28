import { numberedName } from '@ruby/business-rules';
import {
  canonicalJson,
  type ChangesResponse,
  type MenuItemSnapshot,
  type OrderSnapshot,
  type StockItemSnapshot,
} from '@ruby/contracts';
import type { SqliteDatabase } from '../connection/sqliteDatabase.ts';
import { isNameUsed } from './names.ts';
import { insertDownloadedRefund, replaceOrderLines, updateOrder } from './orderChanges.ts';
import { insertOrder, insertOrderLine } from './orders.ts';
import { insertPayment } from './payments.ts';
import { writeMenuItem } from './menu.ts';
import { isRefusedByCloud } from './review.ts';
import { insertStockMovement, writeStockItem } from './stock.ts';

/** People who are only named in a downloaded record. Staff setup decides who may use this PC. */
export function addPeople(database: SqliteDatabase, people: ChangesResponse['people']): void {
  const add = database.prepare(
    'INSERT INTO staff (staff_id, name, role, is_active) VALUES (?, ?, ?, 0) ON CONFLICT DO NOTHING',
  );
  for (const { staffId, name, role } of people) add.run(staffId, name, role);
}

/** True while an entry of this PC about one of these records has not reached the cloud (SYN-12). */
export function hasUnsentEntry(database: SqliteDatabase, recordIds: readonly string[]): boolean {
  return (
    database
      .prepare(
        `SELECT 1 FROM sync_outbox WHERE confirmed_at IS NULL AND record_id IN (SELECT value FROM json_each(?)) LIMIT 1`,
      )
      .get(JSON.stringify(recordIds)) !== undefined
  );
}

/**
 * Makes one order look as it does in the cloud. Money is only ever added. `checksum` is for an order that is new
 * here. The local version goes up only for a real difference, so a person's open screen stays valid otherwise.
 */
export function applyOrder(database: SqliteDatabase, order: OrderSnapshot, checksum: string): void {
  const saved = readComparable(database, order.orderId);
  if (!saved) {
    insertOrder(database, {
      ...order,
      requestChecksum: checksum,
      staffId: order.createdBy,
      sourceDeviceId: isOwnDevice(database, order.deviceId) ? null : order.deviceId,
    });
    order.lines.forEach((line, index) => insertOrderLine(database, order.orderId, index + 1, line));
  }
  // An entry about this order waits for a person, and the cloud does not know what it says. Both stay as they are.
  const isDisputed = isRefusedByCloud(database, order.orderId);
  const isDifferent = saved !== undefined && !isDisputed && saved.content !== comparable(order);
  if (saved && isDifferent) {
    updateOrder(database, {
      ...order,
      version: saved.version + 1,
      isHidden: order.isDeleted,
      editedAt: order.editedAt,
    });
    if (saved.lines !== canonicalJson(order.lines)) replaceOrderLines(database, order.orderId, order.lines);
  }
  for (const payment of order.payments) {
    if (isSaved(database, 'payments', payment.paymentId)) continue;
    insertPayment(database, order.orderId, payment, payment.takenBy, payment.takenAt, null);
  }
  for (const refund of order.refunds) {
    if (!isSaved(database, 'refunds', refund.refundId)) insertDownloadedRefund(database, order.orderId, refund);
  }
  const isHidden = isDisputed ? saved?.isHidden : order.isDeleted;
  database
    .prepare(
      `UPDATE orders SET cloud_version = ?, review_reason = ?, is_hidden = ?, edited_at = coalesce(?, edited_at)
       WHERE order_id = ?`,
    )
    .run(order.version, order.reviewReason, isHidden ? 1 : 0, order.editedAt, order.orderId);
}

interface Comparable {
  readonly version: number;
  readonly isHidden: boolean;
  readonly content: string;
  readonly lines: string;
}

function comparable(order: Omit<OrderSnapshot, 'payments' | 'refunds'>): string {
  const { stage, orderType, tableName, customerPhone, deliveryAddress, totals, lines, isDeleted } = order;
  return canonicalJson({ stage, orderType, tableName, customerPhone, deliveryAddress, totals, lines, isDeleted });
}

function readComparable(database: SqliteDatabase, orderId: string): Comparable | undefined {
  const row = database
    .prepare(
      `SELECT version, is_hidden AS isHidden, json_object('stage', stage, 'orderType', order_type,
         'tableName', table_name, 'customerPhone', customer_phone, 'deliveryAddress', delivery_address,
         'isDeleted', json(iif(is_hidden, 'true', 'false')),
         'totals', json_object('linesPaisa', lines_paisa, 'discountPaisa', discount_paisa,
           'chargesPaisa', charges_paisa, 'taxPaisa', tax_paisa, 'totalPaisa', total_paisa),
         'lines', json((SELECT json_group_array(json_object('lineId', line_id, 'menuItemId', menu_item_id,
             'itemName', item_name, 'sizeName', size_name, 'unitPricePaisa', unit_price_paisa, 'quantity', quantity,
             'discountPaisa', discount_paisa, 'note', note) ORDER BY position)
           FROM order_lines WHERE order_lines.order_id = orders.order_id))) AS content
       FROM orders WHERE order_id = ?`,
    )
    .get(orderId) as { version: number; isHidden: number; content: string } | undefined;
  if (!row) return undefined;
  const content = JSON.parse(row.content) as OrderSnapshot;
  return {
    version: row.version,
    isHidden: row.isHidden === 1,
    content: comparable(content),
    lines: canonicalJson(content.lines),
  };
}

const idColumns = { payments: 'payment_id', refunds: 'refund_id' } as const;
const isSaved = (database: SqliteDatabase, table: keyof typeof idColumns, id: string): boolean =>
  database.prepare(`SELECT 1 FROM ${table} WHERE ${idColumns[table]} = ?`).get(id) !== undefined;

const isOwnDevice = (database: SqliteDatabase, deviceId: string): boolean =>
  database
    .prepare(
      'SELECT 1 FROM device WHERE device_id = ? UNION ALL SELECT 1 FROM previous_devices WHERE device_id = ? LIMIT 1',
    )
    .get(deviceId, deviceId) !== undefined;

/** Removed items first, so their names are free for the others. */
const removedFirst = <Item extends { readonly isRemoved: boolean }>(items: readonly Item[]): Item[] =>
  items.toSorted((left, right) => Number(right.isRemoved) - Number(left.isRemoved));

export function applyMenuItems(database: SqliteDatabase, items: readonly MenuItemSnapshot[]): void {
  for (const { version, isRemoved, ...item } of removedFirst(items)) {
    if (!isRemoved) giveWay(database, 'menu_items', item.name, item.menuItemId);
    writeMenuItem(database, item, { isRemoved, cloudVersion: version });
  }
}

export function applyStock(
  database: SqliteDatabase,
  items: readonly StockItemSnapshot[],
  movements: ChangesResponse['stockMovements'],
): void {
  for (const { version, isRemoved, ...item } of removedFirst(items)) {
    if (!isRemoved) giveWay(database, 'stock_items', item.name, item.stockItemId);
    writeStockItem(database, item, { isRemoved, cloudVersion: version });
  }
  for (const movement of movements) insertStockMovement(database, { ...movement, approvalId: null });
}

/**
 * Another item here still has this name. It gets a number, as the cloud gives it too. If the cloud has a better
 * name for it, that name comes with one of the next changes.
 */
function giveWay(database: SqliteDatabase, table: 'menu_items' | 'stock_items', name: string, itemId: string): void {
  const { id, maxLength } = {
    menu_items: { id: 'menu_item_id', maxLength: 60 },
    stock_items: { id: 'stock_item_id', maxLength: 40 },
  }[table];
  if (!isNameUsed(database, table, name, itemId)) return;
  let copy = 2;
  while (isNameUsed(database, table, numberedName(name, copy, maxLength), '')) copy += 1;
  database
    .prepare(`UPDATE ${table} SET name = ? WHERE is_removed = 0 AND name = ? COLLATE NOCASE AND ${id} <> ?`)
    .run(numberedName(name, copy, maxLength), name, itemId);
}

/** Photos on the menu that this PC does not have yet. */
export function readMissingPictures(database: SqliteDatabase): string[] {
  const rows = database
    .prepare(
      `SELECT DISTINCT picture FROM menu_items
       WHERE is_removed = 0 AND length(picture) = 36
         AND NOT EXISTS (SELECT 1 FROM menu_pictures WHERE picture_id = picture) LIMIT 500`,
    )
    .all() as Array<{ picture: string }>;
  return rows.map(({ picture }) => picture);
}
