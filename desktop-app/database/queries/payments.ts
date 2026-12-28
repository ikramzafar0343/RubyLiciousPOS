import type { PaymentPayload } from '@ruby/contracts';
import type { SqliteDatabase } from '../connection/sqliteDatabase.ts';

export function insertPayment(
  database: SqliteDatabase,
  orderId: string,
  payment: PaymentPayload,
  staffId: string,
  takenAt: string,
  /** The open shift here. Null for a payment taken on another device. */
  shiftId: string | null,
): void {
  database
    .prepare(
      `INSERT INTO payments (
                payment_id, order_id, method, amount_paisa, tendered_paisa, reference, taken_by, taken_at,
                shift_id
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      payment.paymentId,
      orderId,
      payment.method,
      payment.amountPaisa,
      payment.tenderedPaisa,
      payment.reference,
      staffId,
      takenAt,
      shiftId,
    );
}
