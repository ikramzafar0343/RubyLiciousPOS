import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createUuidV7, rupees, toPaisa } from '@ruby/business-rules';
import { openDatabase, type SqliteDatabase, type Staff } from '@ruby/desktop-database';
import type { NewOrderRequest } from '../src/features/orders/newOrderRequest.ts';

export const testStaffId = '01900000-0000-7000-8000-000000000001';
export const testManagerId = '01900000-0000-7000-8000-000000000002';
export const testCashier: Staff = { staffId: testStaffId, name: 'Test cashier', role: 'cashier' };
export const testManager: Staff = { staffId: testManagerId, name: 'Test manager', role: 'manager' };
export type TestDatabase = ReturnType<typeof openDatabase>;

export const testNow = new Date('2026-12-28T09:00:00.000Z');

/** Opens a real SQLite database. Used only by tests. */
export function openTestDatabase(path: string): TestDatabase {
  const database = openDatabase(path);
  database
    .prepare(
      `INSERT INTO device (only_row, device_id, number_series, day_end_minutes) VALUES (1, ?, 'D1', 240)
              ON CONFLICT DO NOTHING`,
    )
    .run('01900000-0000-7000-8000-0000000000d1');
  // Papers are made only when a printer is chosen.
  database.prepare("UPDATE counter_settings SET printer_name = 'Test printer'").run();
  for (const { staffId, name, role } of [testCashier, testManager]) {
    database
      .prepare('INSERT INTO staff (staff_id, name, role, is_active) VALUES (?, ?, ?, 1) ON CONFLICT DO NOTHING')
      .run(staffId, name, role);
  }
  return database;
}

export function makeOrder(changes: Partial<NewOrderRequest> = {}): NewOrderRequest {
  const id = (): string => createUuidV7(testNow);
  return {
    orderId: id(),
    orderType: 'takeaway',
    stage: 'kitchen',
    tableName: null,
    customerName: null,
    customerPhone: null,
    deliveryAddress: null,
    lines: [
      {
        lineId: id(),
        menuItemId: id(),
        itemName: 'Test burger',
        sizeName: null,
        unitPricePaisa: rupees(550),
        quantity: 2,
        discountPaisa: toPaisa(0),
        note: 'No onion',
      },
      {
        lineId: id(),
        menuItemId: id(),
        itemName: 'Test fries',
        sizeName: 'Large',
        unitPricePaisa: rupees(250),
        quantity: 1,
        discountPaisa: toPaisa(0),
        note: null,
      },
    ],
    discountPaisa: toPaisa(0),
    chargesPaisa: toPaisa(0),
    taxPaisa: toPaisa(0),
    payment: {
      paymentId: id(),
      method: 'cash',
      amountPaisa: rupees(1_350),
      tenderedPaisa: rupees(1_500),
      reference: null,
    },
    ...changes,
  };
}

export function readRows(database: SqliteDatabase, sql: string): Array<Record<string, unknown>> {
  return database.prepare(sql).all() as Array<Record<string, unknown>>;
}

export function countRows(database: SqliteDatabase): Record<string, number> {
  const tables = ['orders', 'order_lines', 'payments', 'activity_log', 'print_jobs', 'sync_outbox', 'order_counters'];
  return Object.fromEntries(
    tables.map((table) => [
      table,
      readRows(database, `SELECT count(*) AS total FROM ${table}`)[0]?.['total'] as number,
    ]),
  );
}

/** A new database in its own folder. `close` removes it. */
export function newTestDatabase(): { readonly database: TestDatabase; readonly close: () => void } {
  const folder = mkdtempSync(join(tmpdir(), 'ruby-pos-'));
  const database = openTestDatabase(join(folder, 'pos.db'));
  const close = (): void => {
    database.close();
    rmSync(folder, { recursive: true });
  };
  return { database, close };
}
