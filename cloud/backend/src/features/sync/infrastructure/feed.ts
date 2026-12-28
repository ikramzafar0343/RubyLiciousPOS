import { createHash } from 'node:crypto';
import type { SyncChange } from '@ruby/contracts';
import type { PoolClient } from 'pg';
import { toSafeNumber } from '../../../platform/database.ts';

/**
 * Gives each change the next place in the restaurant's feed. The restaurant row stays locked until the
 * commit, so call this last: places then become visible strictly in order (PG-14).
 */
export async function addToFeed(
  client: PoolClient,
  restaurantId: string,
  mutationIds: readonly string[],
): Promise<void> {
  if (mutationIds.length === 0) return;
  const taken = await client.query<{ before: string }>(
    `UPDATE restaurants SET last_feed_position = last_feed_position + $2
     WHERE restaurant_id = $1 RETURNING last_feed_position - $2 AS before`,
    [restaurantId, mutationIds.length],
  );
  const [row] = taken.rows;
  if (!row) throw new Error('The restaurant was not found');
  const before = toSafeNumber(row.before);
  let mark = await findMark(client, before);
  if (mark === null) throw new Error('The last place in the feed was not found');
  const marks: string[] = [];
  for (const mutationId of mutationIds) {
    mark = createHash('sha256').update(mark).update(mutationId).digest('hex');
    marks.push(mark);
  }
  await client.query(
    `INSERT INTO sync_feed (restaurant_id, position, mutation_id, mark)
     SELECT $1, $2::bigint + m.place, m.mutation_id, m.mark
     FROM unnest($3::uuid[], $4::text[]) WITH ORDINALITY AS m (mutation_id, mark, place)`,
    [restaurantId, before, mutationIds, marks],
  );
}

/** The mark of one place, empty before the first place, or null if the feed does not have that place. */
export async function findMark(client: PoolClient, position: number): Promise<string | null> {
  if (position === 0) return '';
  const result = await client.query<{ mark: string }>('SELECT mark FROM sync_feed WHERE position = $1', [position]);
  return result.rows[0]?.mark ?? null;
}

export interface FeedPage {
  readonly changes: SyncChange[];
  readonly nextPosition: number;
  readonly nextMark: string;
  readonly hasMore: boolean;
}

/** The next facts after a place that this reader has already read. */
export async function readFeedPage(client: PoolClient, after: number, mark: string, limit: number): Promise<FeedPage> {
  const result = await client.query<Omit<SyncChange, 'position'> & { position: string; mark: string }>(
    `SELECT f.position, f.mark, f.mutation_id AS "mutationId", e.kind, e.record_id AS "recordId"
     FROM sync_feed f
     JOIN sync_entries e ON e.restaurant_id = f.restaurant_id AND e.mutation_id = f.mutation_id
     WHERE f.position > $1
     ORDER BY f.position LIMIT $2`,
    [after, limit + 1],
  );
  const page = result.rows.slice(0, limit);
  const last = page.at(-1);
  return {
    changes: page.map(({ position, mutationId, kind, recordId }) => ({
      position: toSafeNumber(position),
      mutationId,
      kind,
      recordId,
    })),
    nextPosition: last ? toSafeNumber(last.position) : after,
    nextMark: last?.mark ?? mark,
    hasMore: result.rows.length > limit,
  };
}
