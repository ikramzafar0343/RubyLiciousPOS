import type { DrawerMoney, Paisa } from '@ruby/business-rules';
import type { SqliteDatabase } from '../connection/sqliteDatabase.ts';

export interface OpenShift {
  readonly shiftId: string;
  readonly openedByName: string;
  readonly openedAt: string;
}

export function findOpenShift(database: SqliteDatabase): OpenShift | undefined {
  return database
    .prepare(
      `SELECT shift_id AS shiftId, name AS openedByName, opened_at AS openedAt
       FROM shifts JOIN staff ON staff_id = opened_by WHERE closed_at IS NULL`,
    )
    .get() as OpenShift | undefined;
}

export interface NewShift {
  readonly shiftId: string;
  readonly staffId: string;
  readonly openedAt: string;
  readonly openingPaisa: Paisa;
}

export function insertShift(database: SqliteDatabase, shift: NewShift): void {
  database
    .prepare('INSERT INTO shifts (shift_id, opened_by, opened_at, opening_paisa) VALUES (?, ?, ?, ?)')
    .run(shift.shiftId, shift.staffId, shift.openedAt, shift.openingPaisa);
}

export function readDrawerMoney(database: SqliteDatabase, shiftId: string): DrawerMoney {
  return database
    .prepare(
      `SELECT opening_paisa AS openingPaisa,
         (SELECT coalesce(sum(amount_paisa), 0) FROM payments
          WHERE payments.shift_id = shifts.shift_id AND method = 'cash') AS takenPaisa,
         (SELECT coalesce(sum(amount_paisa), 0) FROM refunds WHERE refunds.shift_id = shifts.shift_id) AS refundedPaisa,
         (SELECT coalesce(sum(amount_paisa), 0) FROM cash_movements
          WHERE cash_movements.shift_id = shifts.shift_id AND direction = 'in') AS putInPaisa,
         (SELECT coalesce(sum(amount_paisa), 0) FROM cash_movements
          WHERE cash_movements.shift_id = shifts.shift_id AND direction = 'out') AS takenOutPaisa
       FROM shifts WHERE shift_id = ?`,
    )
    .get(shiftId) as DrawerMoney;
}

export interface ClosedShift {
  readonly shiftId: string;
  readonly staffId: string;
  readonly closedAt: string;
  readonly countedPaisa: Paisa;
  readonly expectedPaisa: Paisa;
}

export function closeShift(database: SqliteDatabase, shift: ClosedShift): void {
  database
    .prepare('UPDATE shifts SET closed_by = ?, closed_at = ?, counted_paisa = ?, expected_paisa = ? WHERE shift_id = ?')
    .run(shift.staffId, shift.closedAt, shift.countedPaisa, shift.expectedPaisa, shift.shiftId);
}

export interface CashMovement {
  readonly movementId: string;
  readonly direction: 'in' | 'out';
  readonly amountPaisa: Paisa;
  readonly reason: string;
  readonly staffName: string;
  readonly movedAt: string;
}

/** The newest cash movements of one shift. */
export function readCashMovements(database: SqliteDatabase, shiftId: string): CashMovement[] {
  return database
    .prepare(
      `SELECT movement_id AS movementId, direction, amount_paisa AS amountPaisa, reason, name AS staffName,
              moved_at AS movedAt
       FROM cash_movements JOIN staff ON staff.staff_id = cash_movements.staff_id
       WHERE shift_id = ? ORDER BY moved_at DESC, movement_id DESC LIMIT 100`,
    )
    .all(shiftId) as CashMovement[];
}

export interface NewCashMovement extends Omit<CashMovement, 'staffName'> {
  readonly shiftId: string;
  readonly staffId: string;
}

/** Returns false when this exact movement was already saved, for example after a second tap. */
export function insertCashMovement(database: SqliteDatabase, movement: NewCashMovement): boolean {
  const row = database
    .prepare(
      `INSERT INTO cash_movements (movement_id, shift_id, direction, amount_paisa, reason, staff_id, moved_at)
       VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (movement_id) DO NOTHING RETURNING movement_id`,
    )
    .get(
      movement.movementId,
      movement.shiftId,
      movement.direction,
      movement.amountPaisa,
      movement.reason,
      movement.staffId,
      movement.movedAt,
    );
  return row !== undefined;
}
