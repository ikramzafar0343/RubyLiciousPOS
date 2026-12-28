import { maximumEntriesPerRequest } from '@ruby/contracts';
import type { SqliteDatabase } from '@ruby/desktop-database';
import { BatchSize, retryDelayMs } from './retryDelay.ts';
import { syncOnce, type SyncCloud, type SyncResult } from './syncOnce.ts';

export interface SyncWorker {
  /** Call after saving a sale, so it is sent at once. During a failure pause it changes nothing. */
  wake(): void;
  /** Ends the current request and stops. Anything not confirmed is sent at the next start. */
  stop(): Promise<void>;
  /** The last result, or null before the first one. */
  lastResult(): SyncResult | null;
}

const pauseWhenUpToDateMs = 15_000;

/**
 * Keeps this PC and the cloud the same. It never gives up and never deletes an entry. Selling does not wait
 * for it: network waits happen outside every database transaction. `register` runs before each round. After a
 * backup was put back, it makes the new ID of this PC known to the cloud.
 */
export function startSyncWorker(
  database: SqliteDatabase,
  cloud: SyncCloud,
  register: (signal: AbortSignal) => Promise<SyncResult> = () => Promise.resolve({ kind: 'upToDate' }),
): SyncWorker {
  const stopping = new AbortController();
  const isStopping = (): boolean => stopping.signal.aborted;
  let last: SyncResult | null = null;
  let wakesAsked = 0;
  let endPause: (() => void) | null = null;

  const pause = (milliseconds: number, canWake: boolean): Promise<void> =>
    new Promise((resolve) => {
      const finish = (): void => {
        clearTimeout(timer);
        stopping.signal.removeEventListener('abort', finish);
        endPause = null;
        resolve();
      };
      const timer = setTimeout(finish, milliseconds);
      stopping.signal.addEventListener('abort', finish);
      if (canWake) endPause = finish;
    });

  const run = async (): Promise<void> => {
    let failures = 0;
    // Only a broken connection asks for smaller requests. A busy cloud needs fewer requests, not more.
    const size = new BatchSize(maximumEntriesPerRequest);
    const batchSize = (): number => size.now();
    const onProgress = (): void => {
      failures = 0;
      size.requestWorked();
    };
    while (!isStopping()) {
      const wakesBefore = wakesAsked;
      const job = { database, cloud, signal: stopping.signal, batchSize, onProgress };
      last = await syncSafely(async () => {
        const registered = await register(stopping.signal);
        return registered.kind === 'upToDate' ? syncOnce(job) : registered;
      });
      failures = last.kind === 'upToDate' ? 0 : failures + 1;
      if (last.kind === 'upToDate') size.reset();
      if (last.kind === 'unknown' && last.retryAfterSeconds === 0) size.requestBroke();
      if (isStopping()) return;
      if (failures > 0) await pause(retryDelayMs(failures, last), false);
      else if (wakesAsked === wakesBefore) await pause(pauseWhenUpToDateMs, true);
    }
  };
  const finished = run();

  return {
    wake: () => {
      wakesAsked += 1;
      endPause?.();
    },
    stop: () => {
      stopping.abort();
      return finished;
    },
    lastResult: () => last,
  };
}

/** A local fault, such as a full disk, must be shown and tried again. It must not end the worker. */
async function syncSafely(work: () => Promise<SyncResult>): Promise<SyncResult> {
  try {
    return await work();
  } catch (error) {
    const code = error instanceof Error && 'code' in error ? String(error.code) : 'localFault';
    return { kind: 'unknown', code, retryAfterSeconds: 0 };
  }
}
