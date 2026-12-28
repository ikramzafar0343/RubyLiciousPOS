import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, test } from 'vitest';
import { rupees, toPaisa } from '@ruby/business-rules';
import { maximumRequestBytes } from '@ruby/contracts';
import { readDevice, readWaitingEntries, type SqliteDatabase } from '@ruby/desktop-database';
import {
  countRows,
  makeOrder,
  openTestDatabase,
  readRows,
  testNow,
  testStaffId,
  type TestDatabase,
} from '../../../test-support/orderFixtures.ts';
import { saveNewOrder } from './saveNewOrder.ts';

let folder: string;
let database: TestDatabase;

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'ruby-pos-'));
  database = openTestDatabase(join(folder, 'pos.db'));
});
afterEach(() => {
  database.close();
  rmSync(folder, { recursive: true });
});

const save = (order = makeOrder()) => saveNewOrder(database, order, testStaffId, testNow);
const oneSale = {
  orders: 1,
  order_lines: 2,
  payments: 1,
  activity_log: 1,
  print_jobs: 2,
  sync_outbox: 1,
  order_counters: 1,
};

test('a paid order is saved with everything that belongs to it', () => {
  assert.deepEqual(save(), { orderNumber: 'D1-001', totalPaisa: rupees(1_350), alreadySaved: false });
  assert.deepEqual(countRows(database), oneSale);
});

test('tapping Pay 100 times saves one order and takes one payment', () => {
  const order = makeOrder();
  const results = Array.from({ length: 100 }, () => save(order));
  assert.equal(results.filter((result) => !result.alreadySaved).length, 1);
  assert.deepEqual(new Set(results.map((result) => result.orderNumber)), new Set(['D1-001']));
  assert.deepEqual(countRows(database), oneSale);
});

test('the same order ID with a changed amount is refused and the first order is kept', () => {
  const order = makeOrder();
  save(order);
  assert.throws(() => save({ ...order, chargesPaisa: rupees(100) }), { code: 'orderIdReused' });
  assert.deepEqual(countRows(database), oneSale);
});

test('a failure at any single step leaves nothing behind', () => {
  const order = makeOrder();
  let step = 0;
  for (;;) {
    const failing = failAtStep(database, step + 1);
    try {
      saveNewOrder(failing.database, order, testStaffId, testNow);
    } catch (error) {
      assert.match(String(error), /forced failure/);
      assert.ok(
        Object.values(countRows(database)).every((total) => total === 0),
        `step ${step + 1} left data behind`,
      );
      step += 1;
      continue;
    }
    break;
  }
  assert.ok(step >= 12, `only ${step} steps were tested`);
  assert.deepEqual(countRows(database), oneSale);
  assert.equal(save(makeOrder()).orderNumber, 'D1-002');
});

test('sync numbers have no gaps, even after a failed save', () => {
  save();
  assert.throws(() => save(makeOrder({ orderType: 'delivery' })), { code: 'addressMissing' });
  const other = makeOrder();
  assert.throws(() => save({ ...other, tableName: 'x'.repeat(21) }), { code: 'orderDetailsInvalid' });
  save();
  const rows = readRows(database, 'SELECT sequence FROM sync_outbox ORDER BY sequence');
  assert.deepEqual(
    rows.map((row) => row['sequence']),
    [1, 2],
  );
});

test('details that the cloud would refuse are never saved, and the message does not repeat them', () => {
  const order = makeOrder();
  const [line] = order.lines;
  assert.ok(line);
  const secret = 'Private name';
  for (const wrong of [
    { ...order, lines: [{ ...line, extraField: 1 }], payment: null },
    { ...order, customerName: `${secret}\u0000${'x'.repeat(300_000)}` },
    { ...order, customerName: `${secret}\u0000` },
    { ...order, customerName: `${secret}\ud83d` },
    { ...order, deliveryAddress: '' },
  ]) {
    assert.throws(
      () => save(wrong),
      (error: Error & { code?: string }) => error.code === 'orderDetailsInvalid' && !error.message.includes(secret),
    );
  }
  assert.ok(Object.values(countRows(database)).every((total) => total === 0));
  assert.equal(save(makeOrder({ customerName: 'عائشہ 🍔' })).orderNumber, 'D1-001');
});

test('the largest possible order fits in one request to the cloud', () => {
  const [line] = makeOrder().lines;
  assert.ok(line);
  // A control character takes six bytes in JSON, the most any character can take.
  const widest = (length: number): string => '\u0001'.repeat(length);
  const lines = Array.from({ length: 100 }, () => ({
    ...line,
    lineId: globalThis.crypto.randomUUID(),
    itemName: widest(120),
    sizeName: widest(40),
    note: widest(200),
    unitPricePaisa: rupees(999_999),
    quantity: 999,
  }));
  save(
    makeOrder({
      lines,
      tableName: widest(20),
      customerName: widest(80),
      customerPhone: widest(20),
      deliveryAddress: widest(300),
      payment: null,
    }),
  );
  const [entry] = readWaitingEntries(database, readDevice(database).deviceId, 1);
  assert.ok(Buffer.byteLength(JSON.stringify(entry)) < maximumRequestBytes - 1_024);
});

test('wrong payments, staff and IDs are refused', () => {
  const order = makeOrder();
  const payment = order.payment as NonNullable<typeof order.payment>;
  assert.throws(() => save({ ...order, payment: { ...payment, tenderedPaisa: rupees(1_000) } }), {
    code: 'cashTooLow',
  });
  assert.throws(() => save({ ...order, payment: { ...payment, amountPaisa: rupees(1_351) } }), {
    code: 'paymentTooLarge',
  });
  assert.throws(() => save({ ...order, payment: { ...payment, method: 'card' } }), { code: 'tenderedNotCash' });
  assert.throws(() => save({ ...order, orderId: '1' }), { code: 'idInvalid' });
  database.prepare('UPDATE staff SET is_active = 0').run();
  assert.throws(() => save(order), { code: 'staffNotAllowed' });
  assert.equal(countRows(database)['orders'], 0);
});

test('a held order prints nothing and an unpaid order gets no receipt', () => {
  save(makeOrder({ stage: 'held', payment: null }));
  assert.equal(countRows(database)['print_jobs'], 0);
  save(makeOrder({ payment: null }));
  const documents = readRows(database, 'SELECT document FROM print_jobs').map((row) => row['document']);
  assert.deepEqual(documents, ['kitchen_ticket']);
});

test('order numbers start again each business day', () => {
  save();
  const lateNight = new Date('2026-12-28T20:00:00Z');
  const nextDay = new Date('2026-12-28T23:30:00Z');
  assert.equal(saveNewOrder(database, makeOrder(), testStaffId, lateNight).orderNumber, 'D1-002');
  assert.equal(saveNewOrder(database, makeOrder(), testStaffId, nextDay).orderNumber, 'D1-001');
});

test('saved money, activity and unsent entries cannot be changed or erased', () => {
  save();
  for (const sql of [
    'UPDATE payments SET amount_paisa = 1',
    'DELETE FROM payments',
    "UPDATE activity_log SET action = 'other'",
    'DELETE FROM activity_log',
    'DELETE FROM orders',
    "UPDATE sync_outbox SET payload = '{}'",
    'DELETE FROM sync_outbox',
    'UPDATE orders SET total_paisa = 1',
  ]) {
    assert.throws(() => database.exec(sql), /cannot be|CHECK constraint|FOREIGN KEY/, sql);
  }
  assert.deepEqual(countRows(database), oneSale);
});

test('zero is never stored as a missing amount', () => {
  save(makeOrder({ discountPaisa: rupees(50), payment: null }));
  const [row] = readRows(database, 'SELECT lines_paisa, discount_paisa, tax_paisa, total_paisa FROM orders');
  assert.deepEqual(
    { ...row },
    { lines_paisa: 135_000, discount_paisa: 5_000, tax_paisa: toPaisa(0), total_paisa: 130_000 },
  );
});

/** Passes every call to the real database, except that write number `step` fails. */
function failAtStep(real: TestDatabase, step: number): { database: SqliteDatabase } {
  let calls = 0;
  const count = (): void => {
    calls += 1;
    if (calls === step) throw new Error('forced failure');
  };
  return {
    database: {
      exec: (sql) => {
        if (sql === 'COMMIT') count();
        real.exec(sql);
      },
      prepare: (sql) => {
        const statement = real.prepare(sql);
        return {
          run: (...values) => {
            const result = statement.run(...values);
            count();
            return result;
          },
          get: (...values) => {
            const row = statement.get(...values);
            count();
            return row;
          },
          all: (...values) => statement.all(...values),
        };
      },
    },
  };
}
