import type { StaffList } from '@ruby/contracts';
import type { SqliteDatabase } from '@ruby/desktop-database';
import { syncOnce as syncStoreOnce, type SyncCloud as AnyCloud, type SyncResult } from '@ruby/sync';
import { sqliteSyncStore } from './sqliteSyncStore.ts';

/** The part of the cloud that sync uses. */
export type SyncCloud = AnyCloud<StaffList>;
export type { SyncResult };

export interface SyncJob {
  readonly database: SqliteDatabase;
  readonly cloud: SyncCloud;
  readonly signal: AbortSignal;
  /** Asked before each request. Smaller after failures, so that a weak connection can still finish one. */
  readonly batchSize: () => number;
  /** Called each time something was sent or read and saved. */
  readonly onProgress?: () => void;
}

/** Sends everything that is waiting, then reads everything new. Stops at the first problem. */
export const syncOnce = ({ database, ...job }: SyncJob): Promise<SyncResult> =>
  syncStoreOnce({ ...job, store: sqliteSyncStore(database) });
