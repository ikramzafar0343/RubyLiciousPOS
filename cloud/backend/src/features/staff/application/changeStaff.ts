import { createHash } from 'node:crypto';
import { canonicalJson, type StaffChangeRequest, type StaffChangeResponse, type StaffList } from '@ruby/contracts';
import type { Pool, PoolClient } from 'pg';
import { logAccess } from '../../../platform/accessLog.ts';
import { inRestaurant, lockRestaurant } from '../../../platform/database.ts';
import { ApiProblem } from '../../../platform/problem.ts';
import type { VerifiedDevice } from '../../devices/identifyDevice.ts';
import { requireActiveDevice } from '../../devices/infrastructure/devices.ts';
import { findStaffChangeProblem, hasManager, type StaffChangeProblem } from '../domain/checkStaffChange.ts';
import { clearWrongPins } from '../infrastructure/pinAttempts.ts';
import {
  findStaffChange,
  insertStaffChange,
  readStaffList,
  requireStillManager,
  saveStaffMember,
  saveStaffVersion,
} from '../infrastructure/staff.ts';
import { checkManager } from './checkManager.ts';

export function listStaff(pool: Pool, device: VerifiedDevice): Promise<StaffList> {
  return inRestaurant(pool, device.restaurantId, async (client) => {
    await requireActiveDevice(client, device.deviceId);
    return readStaffList(client);
  });
}

/** Adds or changes one person, once, however often the same request arrives. */
export async function changeStaff(
  pool: Pool,
  device: VerifiedDevice,
  request: StaffChangeRequest,
): Promise<StaffChangeResponse> {
  const { manager, ...change } = request;
  const fingerprint = createHash('sha256')
    .update(canonicalJson({ ...change, managerId: manager?.staffId ?? null }))
    .digest('hex');
  const { restaurantId } = device;

  // Before the PIN check: the first send may have changed this very PIN.
  const earlier = await inRestaurant(pool, restaurantId, async (client) => {
    await requireActiveDevice(client, device.deviceId);
    return findAnswer(client, request.mutationId, fingerprint);
  });
  if (earlier) return earlier;
  const proven = manager ? await checkManager(pool, device, manager, 'manageStaff') : null;

  return inRestaurant(pool, restaurantId, async (client) => {
    await lockRestaurant(client, restaurantId);
    await requireActiveDevice(client, device.deviceId);
    // Two copies of one request may have arrived together, and the other one may be saved now.
    const saved = await findAnswer(client, request.mutationId, fingerprint);
    if (saved) return saved;
    const list = await readStaffList(client);
    if (proven) await requireStillManager(client, proven);
    else if (hasManager(list.staff)) throw new ApiProblem(403, 'staffNotAllowed', 'Only a manager can do this');
    if (list.staffVersion !== request.baseVersion) {
      throw new ApiProblem(409, 'staffListChanged', 'The staff list was changed elsewhere. Look at it again first');
    }
    const { staff } = list;
    const staffVersion = createHash('sha256').update(list.staffVersion).update(request.mutationId).digest('hex');
    const problem = findStaffChangeProblem(staff, request.staff);
    if (problem) throw new ApiProblem(409, problem, problemTitles[problem]);

    await saveStaffVersion(client, restaurantId, staffVersion);
    await saveStaffMember(client, restaurantId, request.staff);
    if (request.staff.pin) await clearWrongPins(client, request.staff.staffId, null);
    await insertStaffChange(client, restaurantId, request.mutationId, { fingerprint, staffVersion });
    const isNew = !staff.some((member) => member.staffId === request.staff.staffId);
    const entry = {
      restaurantId,
      staffId: manager?.staffId ?? request.staff.staffId,
      deviceId: device.deviceId,
      recordId: request.staff.staffId,
    };
    await logAccess(client, { ...entry, action: isNew ? 'staffAdded' : 'staffChanged' });
    if (!isNew && request.staff.pin) await logAccess(client, { ...entry, action: 'pinChanged' });
    return { staffVersion };
  });
}

async function findAnswer(
  client: PoolClient,
  mutationId: string,
  fingerprint: string,
): Promise<StaffChangeResponse | null> {
  const receipt = await findStaffChange(client, mutationId);
  if (!receipt) return null;
  if (receipt.fingerprint !== fingerprint) {
    throw new ApiProblem(409, 'mutationReused', 'This change ID was already used for something different');
  }
  return { staffVersion: receipt.staffVersion };
}

const problemTitles: Readonly<Record<StaffChangeProblem, string>> = {
  staffListFull: 'The staff list is full',
  pinMissing: 'This person needs a new PIN',
  lastManager: 'There must always be one manager who can sign in',
  firstMustBeManager: 'The first person must be a manager',
};
