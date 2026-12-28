import { checkPermission, type StaffAction } from '@ruby/business-rules';
import type { ManagerProof } from '@ruby/contracts';
import type { Pool } from 'pg';
import { logAccess } from '../../../platform/accessLog.ts';
import { inRestaurant } from '../../../platform/database.ts';
import { isPinRight } from '../../../platform/pinHash.ts';
import { ApiProblem } from '../../../platform/problem.ts';
import type { VerifiedDevice } from '../../devices/identifyDevice.ts';
import { requireActiveDevice } from '../../devices/infrastructure/devices.ts';
import { clearWrongPins, countPinAttempt } from '../infrastructure/pinAttempts.ts';
import type { ProvenManager } from '../infrastructure/staff.ts';

/**
 * Proves that a person with permission is standing at this verified device. The slow PIN check runs
 * outside every transaction, so the caller uses `requireStillManager` in the transaction that follows.
 */
export async function checkManager(
  pool: Pool,
  device: VerifiedDevice,
  manager: ManagerProof,
  action: StaffAction,
): Promise<ProvenManager> {
  const { restaurantId, deviceId } = device;
  const attempt = await inRestaurant(pool, restaurantId, async (client) => {
    await requireActiveDevice(client, deviceId);
    return countPinAttempt(client, { restaurantId, deviceId, staffId: manager.staffId });
  });
  if (attempt.kind === 'unknown') throw pinWrong(0);
  if (attempt.kind === 'locked') {
    throw new ApiProblem(403, 'pinLocked', 'Too many wrong PINs. Wait and try again', {
      retryAfterSeconds: attempt.secondsLeft,
    });
  }

  const isRight = await isPinRight(manager.pin, attempt.salt, attempt.hash);
  await inRestaurant(pool, restaurantId, async (client) => {
    if (isRight) return clearWrongPins(client, manager.staffId, deviceId);
    const actionName = attempt.lockSeconds > 0 ? 'pinLocked' : 'pinWrong';
    const entry = { restaurantId, staffId: manager.staffId, deviceId, recordId: manager.staffId };
    return logAccess(client, { ...entry, action: actionName });
  });
  if (!isRight) throw pinWrong(attempt.lockSeconds);
  if (checkPermission(attempt.role, action) !== 'allowed') {
    throw new ApiProblem(403, 'staffNotAllowed', 'Only a manager can do this');
  }
  return { staffId: manager.staffId, pinHash: attempt.hash };
}

const pinWrong = (lockSeconds: number): ApiProblem =>
  new ApiProblem(403, 'pinWrong', 'The PIN is wrong', lockSeconds > 0 ? { retryAfterSeconds: lockSeconds } : {});
