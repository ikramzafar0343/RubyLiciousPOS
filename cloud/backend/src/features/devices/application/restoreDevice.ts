import type { RestoredDevice, SetupResponse } from '@ruby/contracts';
import type { Pool, PoolClient } from 'pg';
import { logAccess } from '../../../platform/accessLog.ts';
import { hasCode, inRestaurant, lockRestaurant } from '../../../platform/database.ts';
import { ApiProblem } from '../../../platform/problem.ts';
import type { VerifiedDevice } from '../identifyDevice.ts';
import { lockDevice, readDeviceName, readSetup, requireActiveDevice } from '../infrastructure/devices.ts';
import {
  findCredentialHash,
  insertRestoredDevice,
  isSeriesTaken,
  replaceDevices,
} from '../infrastructure/restoredDevices.ts';

/** A PC that got its own backup back proves with its old login which device it was. */
export async function replaceOwnDevice(
  pool: Pool,
  old: VerifiedDevice,
  request: RestoredDevice,
): Promise<SetupResponse> {
  const { restaurantId } = old;
  if (!request.previous.some(({ deviceId }) => deviceId === old.deviceId)) {
    throw new ApiProblem(403, 'deviceMismatch', 'This login belongs to a different device');
  }
  try {
    return await inRestaurant(pool, restaurantId, async (client) => {
      await lockDevice(client, old.deviceId);
      await lockRestaurant(client, restaurantId);
      // The answer to the first request may have been lost, so the same request gets the same answer.
      if (await isAlreadyAdded(client, request)) return (await readSetup(client, request.deviceId)).answer;
      await requireActiveDevice(client, old.deviceId);
      const name = await readDeviceName(client, old.deviceId);
      return addRestored(client, restaurantId, name, null, request);
    });
  } catch (error) {
    throw explain(error);
  }
}

export async function isAlreadyAdded(client: PoolClient, request: RestoredDevice): Promise<boolean> {
  const savedHash = await findCredentialHash(client, request.deviceId);
  if (savedHash === null) return false;
  if (savedHash === request.credentialHash) return true;
  throw idUsed();
}

export async function addRestored(
  client: PoolClient,
  restaurantId: string,
  name: string,
  staffId: string | null,
  request: RestoredDevice,
): Promise<SetupResponse> {
  if (await isSeriesTaken(client, request.numberSeries)) {
    throw new ApiProblem(409, 'numberSeriesTaken', 'Another device uses this number series');
  }
  await insertRestoredDevice(client, restaurantId, name, request);
  await replaceDevices(client, restaurantId, name, request);
  const { deviceId } = request;
  const action = request.previous.length === 0 ? 'deviceAdded' : 'deviceRestored';
  await logAccess(client, { restaurantId, action, staffId, deviceId, recordId: null });
  return (await readSetup(client, deviceId)).answer;
}

const idUsed = (): ApiProblem => new ApiProblem(409, 'deviceIdUsed', 'This device ID is already used');

/** The ID or login exists in a restaurant that this one cannot see. */
export function explain(error: unknown): unknown {
  return hasCode(error, ['23505']) ? idUsed() : error;
}
