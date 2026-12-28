import type { SqliteDatabase } from '@ruby/desktop-database';
import { startSyncLoop, type SyncLoop } from '@ruby/sync';
import { syncOnce, type SyncCloud, type SyncResult } from './syncOnce.ts';

export type SyncWorker = SyncLoop;

const pauseWhenUpToDateMs = 15_000;

/**
 * Keeps this PC and the cloud the same. `register` runs before each round. After a backup was put back, it
 * makes the new ID of this PC known to the cloud.
 */
export const startSyncWorker = (
  database: SqliteDatabase,
  cloud: SyncCloud,
  register: (signal: AbortSignal) => Promise<SyncResult> = () => Promise.resolve({ kind: 'upToDate' }),
): SyncWorker =>
  startSyncLoop(async (round) => {
    const registered = await register(round.signal);
    return registered.kind === 'upToDate' ? syncOnce({ database, cloud, ...round }) : registered;
  }, pauseWhenUpToDateMs);
