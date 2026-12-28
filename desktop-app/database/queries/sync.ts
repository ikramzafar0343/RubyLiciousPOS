import type { EntryResult, SyncEntry } from '@ruby/contracts';
import type { SqliteDatabase } from '../connection/sqliteDatabase.ts';

interface OutboxRow extends Omit<SyncEntry, 'payload'> {
  readonly payload: string;
}

export const entryColumns = `mutation_id AS mutationId, device_id AS deviceId, sequence, schema_version AS schemaVersion,
  kind, record_id AS recordId, staff_id AS staffId, occurred_at AS occurredAt, payload`;

/** The oldest entries that the cloud has not confirmed, in order. */
export function readWaitingEntries(database: SqliteDatabase, deviceId: string, limit: number): SyncEntry[] {
  return toEntries(
    database
      .prepare(
        `SELECT ${entryColumns} FROM sync_outbox
                WHERE device_id = ? AND confirmed_at IS NULL ORDER BY sequence LIMIT ?`,
      )
      .all(deviceId, limit),
  );
}

/** Entries from one number on, confirmed or not, for when the cloud asks for an earlier one. */
export function readEntriesFrom(
  database: SqliteDatabase,
  deviceId: string,
  sequence: number,
  limit: number,
): SyncEntry[] {
  return toEntries(
    database
      .prepare(
        `SELECT ${entryColumns} FROM sync_outbox
                WHERE device_id = ? AND sequence >= ? ORDER BY sequence LIMIT ?`,
      )
      .all(deviceId, sequence, limit),
  );
}

/** The number of the last entry made under one ID, or null if there is none. */
export function readLastSequence(database: SqliteDatabase, deviceId: string): number | null {
  const row = database.prepare('SELECT max(sequence) AS last FROM sync_outbox WHERE device_id = ?').get(deviceId);
  return (row as { last: number | null }).last;
}

export function toEntries(rows: unknown[]): SyncEntry[] {
  // Each entry was checked against the shape of its kind before it was saved.
  return (rows as OutboxRow[]).map((row) => ({ ...row, payload: JSON.parse(row.payload) as unknown }) as SyncEntry);
}

export function confirmEntry(database: SqliteDatabase, result: EntryResult, confirmedAt: string): void {
  database
    .prepare(
      `UPDATE sync_outbox
              SET confirmed_at = coalesce(confirmed_at, ?), cloud_outcome = ?, review_reason = ?
              WHERE mutation_id = ?`,
    )
    .run(confirmedAt, result.outcome, result.reviewReason, result.mutationId);
  if (result.outcome === 'applied') return;
  // An order that a person must look at is never hidden.
  database
    .prepare(
      'UPDATE orders SET is_hidden = 0 WHERE order_id = (SELECT record_id FROM sync_outbox WHERE mutation_id = ?)',
    )
    .run(result.mutationId);
}

export function saveClockDifference(database: SqliteDatabase, seconds: number): void {
  database.prepare('UPDATE sync_state SET clock_difference_seconds = ? WHERE only_row = 1').run(seconds);
}

export function saveSyncSuccess(database: SqliteDatabase, finishedAt: string): void {
  database.prepare('UPDATE sync_state SET last_success_at = ? WHERE only_row = 1').run(finishedAt);
}

/** The last change read from the cloud, and the cloud's mark for it. */
export interface FeedPlace {
  readonly position: number;
  readonly mark: string;
}

export function readFeedPlace(database: SqliteDatabase): FeedPlace {
  return database
    .prepare('SELECT feed_position AS position, feed_mark AS mark FROM sync_state WHERE only_row = 1')
    .get() as FeedPlace;
}

export function saveFeedPlace(database: SqliteDatabase, place: FeedPlace): void {
  database
    .prepare('UPDATE sync_state SET feed_position = ?, feed_mark = ? WHERE only_row = 1')
    .run(place.position, place.mark);
}

export interface SyncStatus {
  readonly waiting: number;
  readonly needsReview: number;
  readonly lastSuccessAt: string | null;
  readonly clockDifferenceSeconds: number | null;
  /** Grows with everything read from other devices, so an open screen knows when to read again. */
  readonly feedPosition: number;
}

/** The true numbers for the screen. */
export function readSyncStatus(database: SqliteDatabase): SyncStatus {
  return database
    .prepare(
      `SELECT (SELECT count(*) FROM sync_outbox WHERE confirmed_at IS NULL) AS waiting,
                     (SELECT count(DISTINCT record_id) FROM (
                        SELECT record_id FROM sync_outbox WHERE cloud_outcome = 'needsReview' AND looked_at IS NULL
                          AND review_reason <> 'changedElsewhere'
                        UNION ALL
                        SELECT order_id FROM orders WHERE review_reason IS NOT NULL)) AS needsReview,
                     last_success_at AS lastSuccessAt, clock_difference_seconds AS clockDifferenceSeconds, feed_position AS feedPosition
              FROM sync_state WHERE only_row = 1`,
    )
    .get() as SyncStatus;
}
