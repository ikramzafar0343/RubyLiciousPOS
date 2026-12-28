import { createHash } from 'node:crypto';
import { createSetupCode, createUuidV7, setupCodeMinutes } from '@ruby/business-rules';
import type { ClientBase } from 'pg';

export interface NewRestaurant {
  readonly name: string;
  /** Minutes after midnight when the business day ends. */
  readonly dayEndMinutes: number;
}

/** Done once by the person who runs the server, with the ruby_owner login. */
export async function addRestaurant(client: ClientBase, restaurant: NewRestaurant): Promise<string> {
  const restaurantId = createUuidV7(new Date());
  await client.query('INSERT INTO restaurants (restaurant_id, name, day_end_minutes) VALUES ($1, $2, $3)', [
    restaurantId,
    restaurant.name,
    restaurant.dayEndMinutes,
  ]);
  return restaurantId;
}

/**
 * Blocks a lost device from the server, for when no other device can do it. False if there is no such
 * device. A blocked device can never be used again.
 */
export async function blockDevice(client: ClientBase, restaurantId: string, numberSeries: string): Promise<boolean> {
  // The same order as in the API: first the device, then the restaurant. A device setup must not pass by.
  await client.query('SELECT 1 FROM devices WHERE restaurant_id = $1 AND number_series = $2 FOR NO KEY UPDATE', [
    restaurantId,
    numberSeries,
  ]);
  await client.query('SELECT 1 FROM restaurants WHERE restaurant_id = $1 FOR NO KEY UPDATE', [restaurantId]);
  const result = await client.query(
    `WITH blocked AS (
       UPDATE devices SET status = 'blocked' WHERE restaurant_id = $1 AND number_series = $2 RETURNING device_id
     )
     INSERT INTO access_log (restaurant_id, action, record_id) SELECT $1, 'deviceBlocked', device_id FROM blocked`,
    [restaurantId, numberSeries],
  );
  return result.rowCount === 1;
}

/** A code for the first counter, a phone, or a new counter after every old device was lost. Returned only here. */
export async function addSetupCode(
  client: ClientBase,
  restaurantId: string,
  kind: 'counter' | 'phone',
  deviceName: string,
  code = createSetupCode(),
): Promise<string> {
  await client.query(
    `INSERT INTO device_setup_codes (restaurant_id, code_hash, kind, device_name, expires_at)
     VALUES ($1, $2, $3, $4, now() + make_interval(mins => $5))`,
    [restaurantId, createHash('sha256').update(code).digest(), kind, deviceName, setupCodeMinutes],
  );
  return code;
}
