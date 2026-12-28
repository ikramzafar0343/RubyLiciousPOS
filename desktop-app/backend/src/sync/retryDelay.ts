import type { SyncResult } from './syncOnce.ts';

const shortestDelayMs = 250;
const longestDelayMs = 60_000;

/** A random wait of up to 2, 4, 8 … 60 seconds, and never less than the cloud asked for. */
export function retryDelayMs(failures: number, result: SyncResult, random: () => number = Math.random): number {
  const longest = Math.min(longestDelayMs, 1_000 * 2 ** Math.min(failures, 16));
  const requested = result.kind === 'upToDate' ? 0 : result.retryAfterSeconds * 1_000;
  return requested + Math.max(shortestDelayMs, Math.round(random() * longest));
}

/**
 * How many entries to put in one request: 50, 25, 12 … 1 while requests keep breaking, because a smaller one
 * has a better chance on a weak connection. Each success goes one step back up. Counting stops at 1, so a
 * long outage does not keep requests small afterwards.
 */
export class BatchSize {
  private readonly largest: number;
  private halvings = 0;

  constructor(largest: number) {
    this.largest = largest;
  }

  now(): number {
    return Math.max(1, Math.floor(this.largest / 2 ** this.halvings));
  }

  requestBroke(): void {
    if (this.now() > 1) this.halvings += 1;
  }

  requestWorked(): void {
    this.halvings = Math.max(0, this.halvings - 1);
  }

  reset(): void {
    this.halvings = 0;
  }
}
