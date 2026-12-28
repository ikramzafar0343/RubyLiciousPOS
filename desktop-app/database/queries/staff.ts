import type { StaffRole } from '@ruby/business-rules';
import type { ChangedStaff, SavedPin, StaffList } from '@ruby/contracts';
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

interface MemberRow extends Staff {
  readonly isActive: number;
  readonly salt: string | null;
  readonly hash: string | null;
  readonly phoneSalt: string | null;
  readonly phoneHash: string | null;
}
const toPin = (salt: string | null, hash: string | null): SavedPin | null =>
  salt !== null && hash !== null ? { salt, hash } : null;

/** Everyone, also people who left, because old orders name them. */
export function readStaffMembers(database: SqliteDatabase): ChangedStaff[] {
  const rows = database
    .prepare(
      `SELECT staff_id AS staffId, name, role, is_active AS isActive, pin_salt AS salt, pin_hash AS hash,
              phone_pin_salt AS phoneSalt, phone_pin_hash AS phoneHash
       FROM staff ORDER BY name, staff_id`,
    )
    .all() as MemberRow[];
  return rows.map(({ isActive, salt, hash, phoneSalt, phoneHash, ...row }) => {
    const phonePin = toPin(phoneSalt, phoneHash);
    return { ...row, isActive: isActive === 1, pin: toPin(salt, hash), ...(phonePin && { phonePin }) };
  });
}

const saveMember = `
  INSERT INTO staff (staff_id, name, role, is_active, pin_salt, pin_hash, phone_pin_salt, phone_pin_hash)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT (staff_id) DO UPDATE SET
    name = excluded.name, role = excluded.role, is_active = excluded.is_active,
    wrong_pins = CASE WHEN pin_hash IS excluded.pin_hash THEN wrong_pins ELSE 0 END,
    locked_until = CASE WHEN pin_hash IS excluded.pin_hash THEN locked_until END,
    pin_salt = excluded.pin_salt, pin_hash = excluded.pin_hash,
    phone_pin_salt = excluded.phone_pin_salt, phone_pin_hash = excluded.phone_pin_hash`;

const memberValues = ({
  staffId,
  name,
  role,
  isActive,
  pin,
  phonePin,
}: ChangedStaff): Array<string | number | null> => [
  staffId,
  name,
  role,
  isActive ? 1 : 0,
  pin?.salt ?? null,
  pin?.hash ?? null,
  phonePin?.salt ?? null,
  phonePin?.hash ?? null,
];

/** Changes one person on a PC that has no cloud yet. A null PIN keeps the present one. */
export function saveStaffHere(database: SqliteDatabase, member: ChangedStaff): void {
  const before = readStaffMembers(database).find(({ staffId }) => staffId === member.staffId);
  // A new PIN always replaces both hashes, so an old PIN can never stay valid on phones.
  const { pin, phonePin } = member.pin === null && before ? before : member;
  database.prepare(saveMember).run(...memberValues({ ...member, pin, ...(phonePin && { phonePin }) }));
}

/**
 * Makes this PC's list the same as the cloud's, which keeps the hashes for phones itself. Nobody is erased, because old orders name them. Waits caused
 * by wrong PINs stay unless the PIN itself is new.
 */
export function applyStaffList(database: SqliteDatabase, list: StaffList): void {
  const save = database.prepare(saveMember);
  inTransaction(database, () => {
    database.exec('UPDATE staff SET is_active = 0');
    for (const member of list.staff) save.run(...memberValues(member));
    database.prepare('UPDATE sync_state SET staff_version = ?').run(list.staffVersion);
  });
}
