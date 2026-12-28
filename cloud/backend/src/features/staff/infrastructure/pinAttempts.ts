import { pinLockSeconds, type StaffRole } from '@ruby/business-rules';
import type { PoolClient } from 'pg';

export type PinAttempt =
  | { readonly kind: 'unknown' }
  | { readonly kind: 'locked'; readonly secondsLeft: number }
  | {
      readonly kind: 'open';
      readonly role: StaffRole;
      readonly salt: Buffer;
      readonly hash: Buffer;
      readonly lockSeconds: number;
    };

interface AttemptOf {
  readonly restaurantId: string;
  readonly staffId: string;
  readonly deviceId: string;
}

/**
 * Counts the attempt as wrong before the PIN is checked. Many guesses sent together are then all counted,
 * and a right PIN clears the count afterwards. Each device has its own count for each person.
 */
export async function countPinAttempt(client: PoolClient, attempt: AttemptOf): Promise<PinAttempt> {
  const { restaurantId, staffId, deviceId } = attempt;
  const found = await client.query<{ role: StaffRole; pin_salt: Buffer; pin_hash: Buffer }>(
    'SELECT role, pin_salt, pin_hash FROM staff WHERE staff_id = $1 AND is_active AND pin_hash IS NOT NULL',
    [staffId],
  );
  const [person] = found.rows;
  if (!person) return { kind: 'unknown' };
  await client.query(
    'INSERT INTO pin_attempts (restaurant_id, staff_id, device_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING',
    [restaurantId, staffId, deviceId],
  );
  const counted = await client.query<{ wrong_pins: number; seconds_left: number | null }>(
    `SELECT wrong_pins, ceil(extract(epoch FROM locked_until - now()))::integer AS seconds_left
     FROM pin_attempts WHERE staff_id = $1 AND device_id = $2 FOR NO KEY UPDATE`,
    [staffId, deviceId],
  );
  const [row] = counted.rows;
  if (!row) throw new Error('The count of wrong PINs was not found');
  if (row.seconds_left !== null && row.seconds_left > 0) return { kind: 'locked', secondsLeft: row.seconds_left };
  const lockSeconds = pinLockSeconds(row.wrong_pins + 1);
  await client.query(
    `UPDATE pin_attempts SET wrong_pins = wrong_pins + 1,
       locked_until = CASE WHEN $3::integer > 0 THEN now() + make_interval(secs => $3::integer) END
     WHERE staff_id = $1 AND device_id = $2`,
    [staffId, deviceId, lockSeconds],
  );
  return { kind: 'open', role: person.role, salt: person.pin_salt, hash: person.pin_hash, lockSeconds };
}

/** After a right PIN on one device, or after a new PIN on every device. */
export async function clearWrongPins(client: PoolClient, staffId: string, deviceId: string | null): Promise<void> {
  await client.query(
    `UPDATE pin_attempts SET wrong_pins = 0, locked_until = NULL
     WHERE staff_id = $1 AND ($2::uuid IS NULL OR device_id = $2)`,
    [staffId, deviceId],
  );
}
