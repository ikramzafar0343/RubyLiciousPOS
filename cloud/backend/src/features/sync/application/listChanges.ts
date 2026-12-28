import type { ChangesResponse } from '@ruby/contracts';
import type { Pool } from 'pg';
import { inRestaurant } from '../../../platform/database.ts';
import { ApiProblem } from '../../../platform/problem.ts';
import type { VerifiedDevice } from '../../devices/identifyDevice.ts';
import { requireActiveDevice } from '../../devices/infrastructure/devices.ts';
import { findMark, readFeedPage } from '../infrastructure/feed.ts';

export interface FeedPlace {
  readonly position: number;
  readonly mark: string;
}

/**
 * The next changes after `after`, in the order they were committed. If the cloud was restored from a backup,
 * a place can hold a different change than before. Comparing marks finds that, however many new changes followed.
 */
export async function listChanges(
  pool: Pool,
  device: VerifiedDevice,
  after: FeedPlace,
  limit: number,
): Promise<ChangesResponse> {
  return inRestaurant(pool, device.restaurantId, async (client) => {
    const state = await requireActiveDevice(client, device.deviceId);
    if ((await findMark(client, after.position)) !== after.mark) {
      throw new ApiProblem(409, 'feedChanged', 'This device must read all changes again from the start');
    }
    return { ...(await readFeedPage(client, after.position, after.mark, limit)), ...state };
  });
}
