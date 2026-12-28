import { createHash } from 'node:crypto';
import type { IncomingHttpHeaders } from 'node:http';
import type { Pool } from 'pg';
import { ApiProblem } from '../../platform/problem.ts';
import { readPhoneCredential } from './phoneCookie.ts';

export interface VerifiedDevice {
  readonly restaurantId: string;
  readonly deviceId: string;
}

/**
 * Works out the restaurant and device from the login only, never from anything else in the request.
 * Whether the device is blocked is read later, inside the transaction that depends on it (SYN-20).
 */
export async function identifyDevice(pool: Pool, headers: IncomingHttpHeaders): Promise<VerifiedDevice> {
  const credential =
    headers.authorization === undefined
      ? readPhoneCredential(headers)
      : /^Bearer ([A-Za-z0-9_-]{43})$/.exec(headers.authorization)?.[1];
  if (!credential) throw loginInvalid();
  const result = await pool.query<{ restaurant_id: string; device_id: string }>(
    'SELECT restaurant_id, device_id FROM find_device_by_credential($1)',
    [createHash('sha256').update(credential).digest()],
  );
  const [device] = result.rows;
  if (!device) throw loginInvalid();
  return { restaurantId: device.restaurant_id, deviceId: device.device_id };
}

const loginInvalid = (): ApiProblem => new ApiProblem(401, 'deviceLoginInvalid', 'This device is not signed in');
