import type { StaffRole } from '@ruby/business-rules';
import type { StaffList, StaffMember } from '@ruby/contracts';
import type { PoolClient } from 'pg';
import { ApiProblem } from '../../../platform/problem.ts';

/** The whole list and its version, read in one statement so they always belong together. */
export async function readStaffList(client: PoolClient): Promise<StaffList> {
  const result = await client.query<{
    staff_version: string;
    staff_id: string | null;
    name: string;
    role: StaffRole;
    is_active: boolean;
    pin_salt: Buffer | null;
    pin_hash: Buffer | null;
  }>(
    `SELECT r.staff_version, s.staff_id, s.name, s.role, s.is_active, s.pin_salt, s.pin_hash
     FROM restaurants r LEFT JOIN staff s USING (restaurant_id) ORDER BY s.name, s.staff_id LIMIT 101`,
  );
  const [first] = result.rows;
  if (!first) throw new Error('The restaurant was not found');
  return {
    staffVersion: first.staff_version,
    staff: result.rows.flatMap((row): StaffMember[] =>
      row.staff_id === null
        ? []
        : [
            {
              staffId: row.staff_id,
              name: row.name,
              role: row.role,
              isActive: row.is_active,
              pin:
                row.pin_salt && row.pin_hash
                  ? { salt: row.pin_salt.toString('hex'), hash: row.pin_hash.toString('hex') }
                  : null,
            },
          ],
    ),
  };
}

/** Moves the list to its next version. The restaurant must be locked, so changes happen one at a time. */
export async function saveStaffVersion(client: PoolClient, restaurantId: string, staffVersion: string): Promise<void> {
  await client.query('UPDATE restaurants SET staff_version = $2 WHERE restaurant_id = $1', [
    restaurantId,
    staffVersion,
  ]);
}

/**
 * Checked under the restaurant lock at the end, because the person may have been removed, or given a new
 * PIN, during the slow PIN check.
 */
export async function requireStillManager(client: PoolClient, proven: ProvenManager): Promise<void> {
  const result = await client.query(
    "SELECT 1 FROM staff WHERE staff_id = $1 AND is_active AND role = 'manager' AND pin_hash = $2",
    [proven.staffId, proven.pinHash],
  );
  if (result.rowCount !== 1) throw new ApiProblem(403, 'staffNotAllowed', 'Only a manager can do this');
}

/** A manager whose PIN was right a moment ago. */
export interface ProvenManager {
  readonly staffId: string;
  readonly pinHash: Buffer;
}

export async function saveStaffMember(client: PoolClient, restaurantId: string, member: StaffMember): Promise<void> {
  await client.query(
    `INSERT INTO staff AS s (restaurant_id, staff_id, name, role, is_active, pin_salt, pin_hash)
     VALUES ($1, $2, $3, $4, $5, decode($6, 'hex'), decode($7, 'hex'))
     ON CONFLICT (restaurant_id, staff_id) DO UPDATE SET
       name = excluded.name, role = excluded.role, is_active = excluded.is_active,
       pin_salt = coalesce(excluded.pin_salt, s.pin_salt), pin_hash = coalesce(excluded.pin_hash, s.pin_hash)`,
    [
      restaurantId,
      member.staffId,
      member.name,
      member.role,
      member.isActive,
      member.pin?.salt ?? null,
      member.pin?.hash ?? null,
    ],
  );
}

/** True when a person changed the list through the cloud. */
export async function hasStaffChanges(client: PoolClient): Promise<boolean> {
  return (await client.query('SELECT 1 FROM staff_changes LIMIT 1')).rowCount === 1;
}

export interface StaffChangeReceipt {
  readonly fingerprint: string;
  readonly staffVersion: string;
}

export async function findStaffChange(client: PoolClient, mutationId: string): Promise<StaffChangeReceipt | null> {
  const result = await client.query<{ fingerprint: string; staff_version: string }>(
    `SELECT encode(fingerprint, 'hex') AS fingerprint, staff_version FROM staff_changes WHERE mutation_id = $1`,
    [mutationId],
  );
  const [row] = result.rows;
  return row ? { fingerprint: row.fingerprint, staffVersion: row.staff_version } : null;
}

export async function insertStaffChange(
  client: PoolClient,
  restaurantId: string,
  mutationId: string,
  receipt: StaffChangeReceipt,
): Promise<void> {
  await client.query(
    `INSERT INTO staff_changes (restaurant_id, mutation_id, fingerprint, staff_version)
     VALUES ($1, $2, decode($3, 'hex'), $4)`,
    [restaurantId, mutationId, receipt.fingerprint, receipt.staffVersion],
  );
}
