import { maximumEntriesPerRequest } from '@ruby/contracts';
import { BatchSize, retryDelayMs } from './retryDelay.ts';
import type { SyncResult } from './syncOnce.ts';

export interface SyncLoop {
  /** Call after saving a sale, so it is sent at once. During a failure pause it changes nothing. */
  wake(): void;
  /** Call when the connection may be back. It ends a failure pause and tries at once. */
  retryNow(): void;
  /** Ends the current request and stops. Anything not confirmed is sent at the next start. */
  stop(): Promise<void>;
  /** The last result, or null before the first one. */
  lastResult(): SyncResult | null;
}

/** The size of the next request, and a function to call after each one that worked. */
export interface SyncRound {
  readonly signal: AbortSignal;
  readonly batchSize: () => number;
  readonly onProgress: () => void;
}

/**
 * Keeps this device and the cloud the same. It never gives up and never deletes an entry. Selling does not
 * wait for it: network waits happen outside every database transaction.
 */
export function startSyncLoop(
  runRound: (round: SyncRound) => Promise<SyncResult>,
  pauseWhenUpToDateMs: number,
): SyncLoop {
  const stopping = new AbortController();
  const isStopping = (): boolean => stopping.signal.aborted;
  let last: SyncResult | null = null;
  let wakesAsked = 0;
  let endPause: (() => void) | null = null;
  let endFailurePause: (() => void) | null = null;

  const pause = (milliseconds: number, canWake: boolean): Promise<void> =>
    new Promise((resolve) => {
      const finish = (): void => {
        clearTimeout(timer);
        stopping.signal.removeEventListener('abort', finish);
        endPause = null;
        endFailurePause = null;
        resolve();
      };
      const timer = setTimeout(finish, milliseconds);
      stopping.signal.addEventListener('abort', finish);
      if (canWake) endPause = finish;
      endFailurePause = finish;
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
      last = await syncSafely(() => runRound({ signal: stopping.signal, batchSize, onProgress }));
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
    retryNow: () => {
      wakesAsked += 1;
      endFailurePause?.();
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
