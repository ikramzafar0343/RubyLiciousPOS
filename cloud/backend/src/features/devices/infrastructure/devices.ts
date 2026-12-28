import type { DeviceKind, DeviceList, SetupResponse } from '@ruby/contracts';
import type { PoolClient } from 'pg';
import { toSafeNumber } from '../../../platform/database.ts';
import { ApiProblem } from '../../../platform/problem.ts';

export interface DeviceState {
  readonly confirmedSequence: number;
  readonly staffVersion: string;
}

/** Read inside the transaction that depends on it, so a block takes effect at once (SYN-20). */
export async function requireActiveDevice(client: PoolClient, deviceId: string): Promise<DeviceState> {
  const result = await client.query<{ status: string; last_sequence: string; staff_version: string }>(
    `SELECT d.status, d.last_sequence, r.staff_version
     FROM devices d JOIN restaurants r USING (restaurant_id) WHERE d.device_id = $1`,
    [deviceId],
  );
  const [row] = result.rows;
  if (!row) throw new Error('The verified device was not found');
  if (row.status === 'replaced') {
    throw new ApiProblem(403, 'deviceReplaced', 'This device was put back from a backup and has a new ID');
  }
  if (row.status !== 'active') throw new ApiProblem(403, 'deviceBlocked', 'This device is blocked');
  return { confirmedSequence: toSafeNumber(row.last_sequence), staffVersion: row.staff_version };
}

export async function readDeviceName(client: PoolClient, deviceId: string): Promise<string> {
  const result = await client.query<{ name: string }>('SELECT name FROM devices WHERE device_id = $1', [deviceId]);
  return result.rows[0]?.name ?? 'Counter';
}

export async function readDevices(client: PoolClient): Promise<DeviceList['devices']> {
  const result = await client.query<{
    deviceId: string;
    name: string;
    numberSeries: string;
    status: 'active' | 'blocked' | 'replaced';
    lastSeenAt: Date | null;
  }>(
    `SELECT device_id AS "deviceId", name, number_series AS "numberSeries", status, last_seen_at AS "lastSeenAt"
     FROM devices ORDER BY created_at DESC, device_id LIMIT 100`,
  );
  return result.rows.map((row) => ({ ...row, lastSeenAt: row.lastSeenAt?.toISOString() ?? null }));
}

/** Taken before the restaurant lock, in the same order as a sync, so blocking and syncing cannot collide. */
export async function lockDevice(client: PoolClient, deviceId: string): Promise<void> {
  await client.query('SELECT 1 FROM devices WHERE device_id = $1 FOR NO KEY UPDATE', [deviceId]);
}

/** True if the device exists. Blocking it again changes nothing. */
export async function blockDevice(client: PoolClient, deviceId: string): Promise<boolean> {
  const result = await client.query("UPDATE devices SET status = 'blocked' WHERE device_id = $1", [deviceId]);
  return result.rowCount === 1;
}

const seriesLetters: Readonly<Record<DeviceKind, string>> = { counter: 'D', phone: 'M' };

/**
 * Adds a device with the next free number, for example D2. Numbers of blocked and lost devices are never
 * used again (SYN-19). The restaurant must be locked, so two devices added together get different numbers.
 */
export async function insertDevice(
  client: PoolClient,
  device: { restaurantId: string; deviceId: string; name: string; kind: DeviceKind; credentialHash: string },
): Promise<void> {
  await client.query(
    `INSERT INTO devices (restaurant_id, device_id, name, number_series, credential_hash, status)
     SELECT $1, $2, $3, $4 || (coalesce(max(substr(number_series, 2)::integer), 0) + 1), decode($5, 'hex'), 'active'
     FROM devices WHERE number_series LIKE $4 || '%'`,
    [device.restaurantId, device.deviceId, device.name, seriesLetters[device.kind], device.credentialHash],
  );
}

export async function readSetup(
  client: PoolClient,
  deviceId: string,
): Promise<{ readonly answer: SetupResponse; readonly credentialHash: string }> {
  const result = await client.query<SetupResponse & { credentialHash: string }>(
    `SELECT r.name AS "restaurantName", d.device_id AS "deviceId", d.number_series AS "numberSeries",
            r.day_end_minutes AS "dayEndMinutes", encode(d.credential_hash, 'hex') AS "credentialHash"
     FROM devices d JOIN restaurants r USING (restaurant_id) WHERE d.device_id = $1`,
    [deviceId],
  );
  const [row] = result.rows;
  if (!row) throw new Error('The new device was not found');
  const { credentialHash, ...answer } = row;
  return { answer, credentialHash };
}
