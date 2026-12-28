import type { EntryResult, SyncChange, SyncEntry } from '@ruby/contracts';
import type { SqliteDatabase } from '../connection/sqliteDatabase.ts';
import { findSavedOrder, insertOrder, insertOrderLine } from './orders.ts';
import { insertPayment } from './payments.ts';

interface OutboxRow extends Omit<SyncEntry, 'payload'> {
  readonly payload: string;
}

const entryColumns = `mutation_id AS mutationId, device_id AS deviceId, sequence, schema_version AS schemaVersion,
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

/** True for an entry made on this PC, also one from before a backup was put back. */
export function isOwnEntry(database: SqliteDatabase, mutationId: string): boolean {
  return database.prepare('SELECT 1 FROM sync_outbox WHERE mutation_id = ?').get(mutationId) !== undefined;
}

function toEntries(rows: unknown[]): SyncEntry[] {
  return (rows as OutboxRow[]).map((row) => ({ ...row, payload: JSON.parse(row.payload) as SyncEntry['payload'] }));
}

export function confirmEntry(database: SqliteDatabase, result: EntryResult, confirmedAt: string): void {
  database
    .prepare(
      `UPDATE sync_outbox
              SET confirmed_at = coalesce(confirmed_at, ?), cloud_outcome = ?, review_reason = ?
              WHERE mutation_id = ?`,
    )
    .run(confirmedAt, result.outcome, result.reviewReason, result.mutationId);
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

/** Adds an order made on another device. An order that is already here is left exactly as it is. */
export function addDownloadedOrder(database: SqliteDatabase, change: SyncChange, checksum: string): boolean {
  const { entry, staff } = change;
  if (findSavedOrder(database, entry.recordId)) return false;
  // Known by name only. Staff setup decides who may use this PC.
  database
    .prepare('INSERT INTO staff (staff_id, name, role, is_active) VALUES (?, ?, ?, 0) ON CONFLICT DO NOTHING')
    .run(entry.staffId, staff.name, staff.role);
  insertOrder(database, {
    ...entry.payload,
    orderId: entry.recordId,
    requestChecksum: checksum,
    staffId: entry.staffId,
    createdAt: entry.occurredAt,
    sourceDeviceId: entry.deviceId,
  });
  entry.payload.lines.forEach((line, index) => insertOrderLine(database, entry.recordId, index + 1, line));
  if (entry.payload.payment) {
    insertPayment(database, entry.recordId, entry.payload.payment, entry.staffId, entry.occurredAt, null);
  }
  return true;
}

export interface SyncStatus {
  readonly waiting: number;
  readonly needsReview: number;
  readonly lastSuccessAt: string | null;
  readonly clockDifferenceSeconds: number | null;
}

/** The true numbers for the screen. */
export function readSyncStatus(database: SqliteDatabase): SyncStatus {
  return database
    .prepare(
      `SELECT (SELECT count(*) FROM sync_outbox WHERE confirmed_at IS NULL) AS waiting,
                     (SELECT count(*) FROM sync_outbox WHERE cloud_outcome = 'needsReview') AS needsReview,
                     last_success_at AS lastSuccessAt, clock_difference_seconds AS clockDifferenceSeconds
              FROM sync_state WHERE only_row = 1`,
    )
    .get() as SyncStatus;
}
