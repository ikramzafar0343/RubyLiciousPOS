import type { StaffRole } from '@ruby/business-rules';
import type { SavedPin, StaffList } from '@ruby/contracts';
import type { SqliteDatabase } from '../connection/sqliteDatabase.ts';
import { inTransaction } from '../connection/transaction.ts';

export interface Staff {
  readonly staffId: string;
  readonly name: string;
  readonly role: StaffRole;
}

export function findActiveStaff(database: SqliteDatabase, staffId: string): Staff | undefined {
  return database
    .prepare('SELECT staff_id AS staffId, name, role FROM staff WHERE staff_id = ? AND is_active = 1')
    .get(staffId) as Staff | undefined;
}

export interface StaffLogin extends Staff {
  readonly pin: SavedPin;
  readonly wrongPins: number;
  readonly lockedUntil: string | null;
}

interface LoginRow extends Staff {
  readonly salt: string;
  readonly hash: string;
  readonly wrongPins: number;
  readonly lockedUntil: string | null;
}

/** Everyone who can sign in here, in the order of the sign-in screen. The list has at most 100 people. */
export function readStaffLogins(database: SqliteDatabase): StaffLogin[] {
  const rows = database
    .prepare(
      `SELECT staff_id AS staffId, name, role, pin_salt AS salt, pin_hash AS hash, wrong_pins AS wrongPins,
              locked_until AS lockedUntil
       FROM staff WHERE is_active = 1 AND pin_hash IS NOT NULL ORDER BY name, staff_id LIMIT 100`,
    )
    .all() as LoginRow[];
  return rows.map(({ salt, hash, ...row }) => ({ ...row, pin: { salt, hash } }));
}

export function saveWrongPins(
  database: SqliteDatabase,
  staffId: string,
  wrongPins: number,
  lockedUntil: string | null,
): void {
  database
    .prepare('UPDATE staff SET wrong_pins = ?, locked_until = ? WHERE staff_id = ?')
    .run(wrongPins, lockedUntil, staffId);
}

export function readStaffVersion(database: SqliteDatabase): string {
  const row = database.prepare('SELECT staff_version AS version FROM sync_state').get() as { version: string };
  return row.version;
}

/**
 * Makes this PC's list the same as the cloud's. Nobody is erased, because old orders name them. Waits caused
 * by wrong PINs stay unless the PIN itself is new.
 */
export function applyStaffList(database: SqliteDatabase, list: StaffList): void {
  const save = database.prepare(
    `INSERT INTO staff (staff_id, name, role, is_active, pin_salt, pin_hash) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT (staff_id) DO UPDATE SET
       name = excluded.name, role = excluded.role, is_active = excluded.is_active,
       wrong_pins = CASE WHEN pin_hash IS excluded.pin_hash THEN wrong_pins ELSE 0 END,
       locked_until = CASE WHEN pin_hash IS excluded.pin_hash THEN locked_until END,
       pin_salt = excluded.pin_salt, pin_hash = excluded.pin_hash`,
  );
  inTransaction(database, () => {
    database.exec('UPDATE staff SET is_active = 0');
    for (const { staffId, name, role, isActive, pin } of list.staff) {
      save.run(staffId, name, role, isActive ? 1 : 0, pin?.salt ?? null, pin?.hash ?? null);
    }
    database.prepare('UPDATE sync_state SET staff_version = ?').run(list.staffVersion);
  });
}
