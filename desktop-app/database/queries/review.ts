import type { SyncEntry } from '@ruby/contracts';
import type { SqliteDatabase } from '../connection/sqliteDatabase.ts';
import { entryColumns, toEntries } from './sync.ts';

/** The cloud lost nothing, but it did not use this entry. */
export interface RefusedEntry {
  readonly entry: SyncEntry;
  readonly reason: string;
}

/** What the cloud did not use and nobody looked at, except orders. For each record only the newest one. */
export function readRefusedEntries(database: SqliteDatabase, limit: number): RefusedEntry[] {
  const rows = database
    .prepare(
      `SELECT ${entryColumns}, review_reason AS reason FROM sync_outbox AS newest
       WHERE cloud_outcome = 'needsReview' AND looked_at IS NULL AND kind NOT IN ('orderCreated', 'orderChanged')
         AND NOT EXISTS (
           SELECT 1 FROM sync_outbox AS later WHERE later.record_id = newest.record_id
             AND later.cloud_outcome = 'needsReview' AND later.looked_at IS NULL AND later.occurred_at > newest.occurred_at)
       ORDER BY occurred_at LIMIT ?`,
    )
    .all(limit) as Array<{ reason: string }>;
  return toEntries(rows).map((entry, index) => {
    const { reason, ...fields } = { ...entry, reason: rows[index]?.reason ?? '' };
    return { entry: fields, reason };
  });
}

export function markLookedAt(database: SqliteDatabase, recordId: string, lookedAt: string): void {
  database
    .prepare(
      `UPDATE sync_outbox SET looked_at = ?
       WHERE record_id = ? AND cloud_outcome = 'needsReview' AND looked_at IS NULL`,
    )
    .run(lookedAt, recordId);
}

/** True when the cloud keeps an entry about this record for a person. It takes no more work for the record then. */
export function isRefusedByCloud(database: SqliteDatabase, recordId: string): boolean {
  return (
    database
      .prepare(
        `SELECT 1 FROM sync_outbox
         WHERE cloud_outcome = 'needsReview' AND review_reason <> 'changedElsewhere' AND record_id = ?`,
      )
      .get(recordId) !== undefined
  );
}
