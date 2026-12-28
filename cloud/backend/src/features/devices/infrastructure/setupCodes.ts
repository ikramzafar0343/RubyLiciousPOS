import { setupCodeMinutes } from '@ruby/business-rules';
import type { DeviceKind } from '@ruby/contracts';
import type { Pool, PoolClient } from 'pg';

export interface SetupCode {
  readonly kind: DeviceKind;
  readonly deviceName: string;
  readonly createdBy: string | null;
  readonly createdOn: string | null;
  readonly expiresAt: Date;
  readonly isExpired: boolean;
  /** The device already made with this code. */
  readonly deviceId: string | null;
}

export async function findRestaurantBySetupCode(pool: Pool, codeHash: string): Promise<string | null> {
  const result = await pool.query<{ restaurant_id: string | null }>(
    "SELECT find_restaurant_by_setup_code(decode($1, 'hex')) AS restaurant_id",
    [codeHash],
  );
  return result.rows[0]?.restaurant_id ?? null;
}

/** Locks the code until the commit, so two devices cannot use it together. */
export async function lockSetupCode(client: PoolClient, codeHash: string): Promise<SetupCode | null> {
  const result = await client.query<SetupCode>(
    `SELECT kind, device_name AS "deviceName", created_by AS "createdBy", created_on AS "createdOn",
            expires_at AS "expiresAt", expires_at <= now() AS "isExpired", device_id AS "deviceId"
     FROM device_setup_codes WHERE code_hash = decode($1, 'hex') FOR NO KEY UPDATE`,
    [codeHash],
  );
  return result.rows[0] ?? null;
}

/** Returns true if the code is new, or false if this hash was already used for a code. */
export async function insertSetupCode(
  client: PoolClient,
  code: {
    restaurantId: string;
    codeHash: string;
    kind: DeviceKind;
    deviceName: string;
    createdBy: string;
    createdOn: string;
  },
): Promise<boolean> {
  const result = await client.query(
    `INSERT INTO device_setup_codes (restaurant_id, code_hash, kind, device_name, created_by, created_on, expires_at)
     VALUES ($1, decode($2, 'hex'), $3, $4, $5, $6, now() + make_interval(mins => $7)) ON CONFLICT DO NOTHING`,
    [code.restaurantId, code.codeHash, code.kind, code.deviceName, code.createdBy, code.createdOn, setupCodeMinutes],
  );
  return result.rowCount === 1;
}

/**
 * False if the device that made the code was blocked, or its manager was removed, after the code was made.
 * A code made on the server names neither. The restaurant must be locked.
 */
export async function isMakerStillTrusted(client: PoolClient, code: SetupCode): Promise<boolean> {
  const result = await client.query<{ trusted: boolean }>(
    `SELECT ($1::uuid IS NULL OR EXISTS (SELECT 1 FROM devices WHERE device_id = $1 AND status = 'active'))
        AND ($2::uuid IS NULL OR EXISTS (SELECT 1 FROM staff WHERE staff_id = $2 AND is_active AND role = 'manager'))
        AS trusted`,
    [code.createdOn, code.createdBy],
  );
  return result.rows[0]?.trusted === true;
}

export async function useSetupCode(client: PoolClient, codeHash: string, deviceId: string): Promise<void> {
  await client.query("UPDATE device_setup_codes SET device_id = $2 WHERE code_hash = decode($1, 'hex')", [
    codeHash,
    deviceId,
  ]);
}
