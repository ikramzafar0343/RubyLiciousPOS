import type { CashMovedPayload, ShiftClosedPayload, ShiftStartedPayload } from '@ruby/contracts';
import type { Author } from './trySave.ts';

export async function saveShiftStart(author: Author, { openingPaisa }: ShiftStartedPayload): Promise<string | null> {
  const { client, restaurantId, entry } = author;
  await client.query(
    `INSERT INTO shifts (restaurant_id, shift_id, device_id, opened_by, opened_at, opening_paisa)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [restaurantId, entry.recordId, entry.deviceId, entry.staffId, entry.occurredAt, openingPaisa],
  );
  return null;
}

export async function saveCashMovement(author: Author, movement: CashMovedPayload): Promise<string | null> {
  const { client, restaurantId, entry } = author;
  if (!(await isShiftOpen(author))) return 'shiftNotOpen';
  await client.query(
    `INSERT INTO cash_movements (restaurant_id, movement_id, shift_id, direction, amount_paisa, reason, approval_id,
                                 staff_id, moved_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [
      restaurantId,
      movement.movementId,
      entry.recordId,
      movement.direction,
      movement.amountPaisa,
      movement.reason,
      movement.approval?.approvalId ?? null,
      entry.staffId,
      entry.occurredAt,
    ],
  );
  return null;
}

export async function saveShiftClose(author: Author, closed: ShiftClosedPayload): Promise<string | null> {
  const { client, entry } = author;
  if (!(await isShiftOpen(author))) return 'shiftNotOpen';
  await client.query(
    'UPDATE shifts SET closed_by = $2, closed_at = $3, counted_paisa = $4, expected_paisa = $5 WHERE shift_id = $1',
    [entry.recordId, entry.staffId, entry.occurredAt, closed.countedPaisa, closed.expectedPaisa],
  );
  return null;
}

/** A backup that was put back goes on with the same shift under a new device ID, so the device is not compared. */
async function isShiftOpen({ client, entry }: Author): Promise<boolean> {
  const result = await client.query('SELECT 1 FROM shifts WHERE shift_id = $1 AND closed_at IS NULL FOR UPDATE', [
    entry.recordId,
  ]);
  return result.rowCount === 1;
}
