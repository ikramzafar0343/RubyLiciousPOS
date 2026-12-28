import type { ChangesResponse, PictureResponse } from '@ruby/contracts';
import type { Pool } from 'pg';
import { inRestaurant } from '../../../platform/database.ts';
import { ApiProblem } from '../../../platform/problem.ts';
import type { VerifiedDevice } from '../../devices/identifyDevice.ts';
import { requireActiveDevice } from '../../devices/infrastructure/devices.ts';
import { findMark, readFeedPage } from '../infrastructure/feed.ts';
import { findPicture, readSnapshots } from '../infrastructure/snapshots.ts';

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
    const page = await readFeedPage(client, after.position, after.mark, limit);
    return { ...page, ...(await readSnapshots(client, page.changes)), ...state };
  });
}

/** One photo of the menu. Devices ask for the ones they do not have yet. */
export async function readPicture(pool: Pool, device: VerifiedDevice, pictureId: string): Promise<PictureResponse> {
  return inRestaurant(pool, device.restaurantId, async (client) => {
    await requireActiveDevice(client, device.deviceId);
    const image = await findPicture(client, pictureId);
    if (image === null) throw new ApiProblem(404, 'pictureUnknown', 'There is no such picture');
    return { image };
  });
}
