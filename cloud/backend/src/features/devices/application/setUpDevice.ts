import { createHash } from 'node:crypto';
import { createUuidV7 } from '@ruby/business-rules';
import type { RestoredDevice, SetupRequest, SetupResponse } from '@ruby/contracts';
import type { Pool, PoolClient } from 'pg';
import { logAccess } from '../../../platform/accessLog.ts';
import { hasCode, inRestaurant, lockRestaurant } from '../../../platform/database.ts';
import { ApiProblem } from '../../../platform/problem.ts';
import { insertDevice, readSetup } from '../infrastructure/devices.ts';
import { addFirstStaff } from '../../staff/application/addFirstStaff.ts';
import { addRestored, explain, isAlreadyAdded } from './restoreDevice.ts';
import {
  findRestaurantBySetupCode,
  isMakerStillTrusted,
  lockSetupCode,
  useSetupCode,
  type SetupCode,
} from '../infrastructure/setupCodes.ts';

/**
 * Turns a one-time code into a device. The device made its login itself, so repeating the request after a
 * lost answer returns the same device, even after the code has expired. Every refusal looks the same.
 */
export async function setUpDevice(pool: Pool, request: SetupRequest, now: Date): Promise<SetupResponse> {
  const codeHash = createHash('sha256').update(request.code).digest('hex');
  const restaurantId = await findRestaurantBySetupCode(pool, codeHash);
  if (restaurantId === null) throw setupCodeInvalid();
  try {
    return await inRestaurant(pool, restaurantId, async (client) => {
      await lockRestaurant(client, restaurantId);
      const code = await lockSetupCode(client, codeHash);
      if (!code) throw setupCodeInvalid();
      if (code.deviceId !== null) {
        const { answer, credentialHash } = await readSetup(client, code.deviceId);
        if (credentialHash !== request.credentialHash) throw setupCodeInvalid();
        if (request.staff) await addFirstStaff(client, restaurantId, request.staff, true);
        return answer;
      }
      if (code.isExpired || !(await isMakerStillTrusted(client, code))) throw setupCodeInvalid();

      const { credentialHash, restored, staff } = request;
      if (restored) {
        const answer = await setUpRestored(client, restaurantId, code, { ...restored, credentialHash }, staff);
        await useSetupCode(client, codeHash, restored.deviceId);
        return answer;
      }
      const deviceId = createUuidV7(now);
      await insertDevice(client, { restaurantId, deviceId, name: code.deviceName, kind: code.kind, credentialHash });
      await useSetupCode(client, codeHash, deviceId);
      await logAccess(client, {
        restaurantId,
        action: 'deviceAdded',
        staffId: code.createdBy,
        deviceId,
        recordId: null,
      });
      return (await readSetup(client, deviceId)).answer;
    });
  } catch (error) {
    // This login already belongs to a device. A correct device never sends one login with two codes.
    if (hasCode(error, ['23505']) && error.constraint === 'devices_credential_hash_key') throw setupCodeInvalid();
    throw request.restored ? explain(error) : error;
  }
}

/**
 * A PC that already sells: with a backup of another PC, or without a cloud until now. Whoever made the code
 * decided that it joins.
 */
async function setUpRestored(
  client: PoolClient,
  restaurantId: string,
  code: SetupCode,
  request: RestoredDevice,
  staff: SetupRequest['staff'],
): Promise<SetupResponse> {
  if (code.kind !== 'counter') throw setupCodeInvalid();
  const isRepeated = await isAlreadyAdded(client, request);
  if (staff) await addFirstStaff(client, restaurantId, staff, isRepeated);
  if (isRepeated) return (await readSetup(client, request.deviceId)).answer;
  return addRestored(client, restaurantId, code.deviceName, code.createdBy, request);
}

const setupCodeInvalid = (): ApiProblem =>
  new ApiProblem(403, 'setupCodeInvalid', 'This setup code is wrong, used or too old. Ask for a new one');
