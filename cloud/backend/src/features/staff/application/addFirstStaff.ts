import { createHash } from 'node:crypto';
import { canonicalJson, hasManager, type ChangedStaff } from '@ruby/contracts';
import type { PoolClient } from 'pg';
import { ApiProblem } from '../../../platform/problem.ts';
import { hasStaffChanges, readStaffList, saveStaffMember, saveStaffVersion } from '../infrastructure/staff.ts';

/**
 * Takes over the people of a PC that worked without a cloud until now, all or none. The restaurant must be
 * locked. When the answer to the first request was lost, the PC may have changed its list before it asks
 * again. That newer list is taken as long as nobody changed the list in the cloud.
 */
export async function addFirstStaff(
  client: PoolClient,
  restaurantId: string,
  staff: readonly ChangedStaff[],
  isRepeated: boolean,
): Promise<void> {
  const present = await readStaffList(client);
  if (present.staff.length > 0) {
    if (!isRepeated) {
      throw new ApiProblem(409, 'staffInCloud', 'This restaurant already has a staff list in the cloud');
    }
    if (await hasStaffChanges(client)) return;
  }
  if (!hasManager(staff) || new Set(staff.map(({ staffId }) => staffId)).size !== staff.length) {
    throw new ApiProblem(409, 'staffListInvalid', 'The staff list of this PC is not complete');
  }
  for (const member of staff) await saveStaffMember(client, restaurantId, member);
  const staffVersion = createHash('sha256').update(present.staffVersion).update(canonicalJson(staff)).digest('hex');
  await saveStaffVersion(client, restaurantId, staffVersion);
}
