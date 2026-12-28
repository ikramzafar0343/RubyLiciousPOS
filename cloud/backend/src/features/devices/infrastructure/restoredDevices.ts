import { randomBytes } from 'node:crypto';
import type { RestoredDevice } from '@ruby/contracts';
import type { PoolClient } from 'pg';
import { insertDevice } from './devices.ts';

export async function findCredentialHash(client: PoolClient, deviceId: string): Promise<string | null> {
  const result = await client.query<{ hash: string }>(
    "SELECT encode(credential_hash, 'hex') AS hash FROM devices WHERE device_id = $1",
    [deviceId],
  );
  return result.rows[0]?.hash ?? null;
}

export async function isSeriesTaken(client: PoolClient, numberSeries: string): Promise<boolean> {
  const result = await client.query('SELECT 1 FROM devices WHERE number_series = $1', [numberSeries]);
  return result.rowCount === 1;
}

/** Adds the device with the ID and series it already uses. */
export async function insertRestoredDevice(
  client: PoolClient,
  restaurantId: string,
  name: string,
  device: RestoredDevice,
): Promise<void> {
  await client.query(
    `INSERT INTO devices (restaurant_id, device_id, name, number_series, credential_hash, status)
     VALUES ($1, $2, $3, $4, decode($5, 'hex'), 'active')`,
    [restaurantId, device.deviceId, name, device.numberSeries, device.credentialHash],
  );
}

/**
 * Makes the new device the successor of its previous ones. A blocked one stays blocked. One the cloud never
 * heard of, because the PC was restored twice while offline, is added without a usable login.
 */
export async function replaceDevices(
  client: PoolClient,
  restaurantId: string,
  name: string,
  device: RestoredDevice,
): Promise<void> {
  const known = await client.query<{ device_id: string }>(
    'SELECT device_id FROM devices WHERE device_id = ANY ($1::uuid[])',
    [device.previous.map(({ deviceId }) => deviceId)],
  );
  const knownIds = new Set(known.rows.map((row) => row.device_id));
  for (const { deviceId, numberSeries } of device.previous) {
    if (knownIds.has(deviceId) || deviceId === device.deviceId) continue;
    const credentialHash = randomBytes(32).toString('hex');
    if (await isSeriesTaken(client, numberSeries)) {
      await insertDevice(client, { restaurantId, deviceId, name, kind: 'counter', credentialHash });
    } else {
      await insertRestoredDevice(client, restaurantId, name, { ...device, deviceId, numberSeries, credentialHash });
    }
  }
  await client.query(
    `UPDATE devices SET replaced_by = $1, status = CASE status WHEN 'blocked' THEN 'blocked' ELSE 'replaced' END
     WHERE device_id <> $1 AND (device_id = ANY ($2::uuid[]) OR replaced_by = ANY ($2::uuid[]))`,
    [device.deviceId, device.previous.map(({ deviceId }) => deviceId)],
  );
}
