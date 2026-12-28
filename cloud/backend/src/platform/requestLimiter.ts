import { createHash } from 'node:crypto';
import type { Pool } from 'pg';
import { ApiProblem, unavailable } from './problem.ts';

const windowSeconds = 60;

/**
 * Counts one request in a fixed one-minute window, atomically and shared by every copy of the API.
 * If the counter cannot be used, the error goes up and the request is refused, never let through.
 */
export async function countRequest(pool: Pool, bucket: string, limit: number): Promise<void> {
  const { used, secondsLeft } = await addOne(pool, bucket).catch((error: unknown) => {
    throw unavailable(error);
  });
  if (used > limit) {
    throw new ApiProblem(429, 'tooManyRequests', 'Too many requests. Wait and try again', {
      retryAfterSeconds: Math.max(1, secondsLeft),
    });
  }
}

async function addOne(pool: Pool, bucket: string): Promise<{ used: number; secondsLeft: number }> {
  const result = await pool.query<{ used: number; secondsLeft: number }>(
    `INSERT INTO request_counters AS c (bucket, window_started_at, used) VALUES ($1, now(), 1)
     ON CONFLICT (bucket) DO UPDATE SET
       used = CASE WHEN c.window_started_at <= now() - make_interval(secs => $2) THEN 1 ELSE c.used + 1 END,
       window_started_at =
         CASE WHEN c.window_started_at <= now() - make_interval(secs => $2) THEN now() ELSE c.window_started_at END
     RETURNING used,
       ceil(extract(epoch FROM window_started_at + make_interval(secs => $2) - now()))::integer AS "secondsLeft"`,
    [bucket, windowSeconds],
  );
  const [row] = result.rows;
  if (!row) throw new Error('The request counter gave no answer');
  return row;
}

/** Addresses share 65,536 buckets. The table stays small and no address is stored. */
export function addressBucket(address: string): string {
  return `address:${createHash('sha256').update(address).digest('hex').slice(0, 4)}`;
}
