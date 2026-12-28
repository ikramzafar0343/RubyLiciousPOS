import type { BlockRequest, BlockResponse, DeviceList, SetupCodeRequest, SetupCodeResponse } from '@ruby/contracts';
import type { Pool } from 'pg';
import { logAccess } from '../../../platform/accessLog.ts';
import { inRestaurant, lockRestaurant } from '../../../platform/database.ts';
import { ApiProblem } from '../../../platform/problem.ts';
import { checkManager } from '../../staff/application/checkManager.ts';
import { requireStillManager } from '../../staff/infrastructure/staff.ts';
import type { VerifiedDevice } from '../identifyDevice.ts';
import { blockDevice, lockDevice, readDevices, requireActiveDevice } from '../infrastructure/devices.ts';
import { insertSetupCode, lockSetupCode } from '../infrastructure/setupCodes.ts';

/** Allows one new device for ten minutes. The same request sent again gives the same answer. */
export async function makeSetupCode(
  pool: Pool,
  device: VerifiedDevice,
  request: SetupCodeRequest,
): Promise<SetupCodeResponse> {
  const proven = await checkManager(pool, device, request.manager, 'manageSettings');
  const { restaurantId, deviceId } = device;
  const { codeHash, kind, deviceName, manager } = request;
  return inRestaurant(pool, restaurantId, async (client) => {
    await lockRestaurant(client, restaurantId);
    await requireActiveDevice(client, deviceId);
    await requireStillManager(client, proven);
    const code = { restaurantId, codeHash, kind, deviceName, createdBy: manager.staffId, createdOn: deviceId };
    const isNew = await insertSetupCode(client, code);
    const saved = await lockSetupCode(client, codeHash);
    const isSame =
      saved?.createdBy === code.createdBy &&
      saved.createdOn === deviceId &&
      saved.kind === kind &&
      saved.deviceName === deviceName;
    if (!isSame) throw new ApiProblem(409, 'setupCodeReused', 'Make a new setup code and try again');
    if (isNew) {
      const entry = { restaurantId, staffId: manager.staffId, deviceId, recordId: null };
      await logAccess(client, { ...entry, action: 'setupCodeMade' });
    }
    return { expiresAt: saved.expiresAt.toISOString() };
  });
}

export function listDevices(pool: Pool, device: VerifiedDevice): Promise<DeviceList> {
  return inRestaurant(pool, device.restaurantId, async (client) => {
    await requireActiveDevice(client, device.deviceId);
    return { devices: await readDevices(client) };
  });
}

/** For a lost phone or a stolen PC (SEC-24). It can come back only as a new device with a new code. */
export async function blockOtherDevice(
  pool: Pool,
  device: VerifiedDevice,
  request: BlockRequest,
): Promise<BlockResponse> {
  if (request.deviceId === device.deviceId) {
    throw new ApiProblem(409, 'deviceIsThisOne', 'Block this device from another device');
  }
  const proven = await checkManager(pool, device, request.manager, 'manageSettings');
  const { restaurantId, deviceId } = device;
  return inRestaurant(pool, restaurantId, async (client) => {
    await lockDevice(client, request.deviceId);
    await lockRestaurant(client, restaurantId);
    await requireActiveDevice(client, deviceId);
    await requireStillManager(client, proven);
    if (!(await blockDevice(client, request.deviceId))) {
      throw new ApiProblem(404, 'deviceNotFound', 'This device was not found');
    }
    const entry = { restaurantId, staffId: request.manager.staffId, deviceId, recordId: request.deviceId };
    await logAccess(client, { ...entry, action: 'deviceBlocked' });
    return { status: 'blocked' };
  });
}
