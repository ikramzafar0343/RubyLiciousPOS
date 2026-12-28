import type { EntryResult } from '@ruby/contracts';
import type { PoolClient } from 'pg';
import { toSafeNumber } from '../../../platform/database.ts';
import { ApiProblem } from '../../../platform/problem.ts';
import type { FingerprintedEntry, Receipt } from '../domain/planBatch.ts';

export interface LockedDevice {
  readonly numberSeries: string;
  readonly lastSequence: number;
  readonly status: 'active' | 'blocked' | 'replaced';
  /** The device that took over after a backup was put back. */
  readonly replacedBy: string | null;
}

/** Holds the device row until the transaction ends, so one device is handled one request at a time. */
export async function lockDevice(client: PoolClient, deviceId: string): Promise<LockedDevice> {
  const result = await client.query<{
    number_series: string;
    last_sequence: string;
    status: string;
    replaced_by: string | null;
  }>('SELECT number_series, last_sequence, status, replaced_by FROM devices WHERE device_id = $1 FOR NO KEY UPDATE', [
    deviceId,
  ]);
  const [row] = result.rows;
  if (!row) throw new ApiProblem(403, 'deviceMismatch', 'These entries belong to a different device');
  return {
    numberSeries: row.number_series,
    lastSequence: toSafeNumber(row.last_sequence),
    status: row.status as LockedDevice['status'],
    replacedBy: row.replaced_by,
  };
}

export async function findReceipts(
  client: PoolClient,
  mutationIds: readonly string[],
): Promise<ReadonlyMap<string, Receipt>> {
  const result = await client.query<Receipt>(
    `SELECT mutation_id AS "mutationId", device_id AS "deviceId", encode(fingerprint, 'hex') AS fingerprint,
            outcome, review_reason AS "reviewReason"
     FROM sync_entries WHERE mutation_id = ANY ($1::uuid[])`,
    [mutationIds],
  );
  return new Map(result.rows.map((receipt) => [receipt.mutationId, receipt]));
}

/** An edit that was refused because another device was first changes nothing, so later work may go on. */
const harmlessReason = 'changedElsewhere';
export const isBlockingReason = (reason: string): boolean => reason !== harmlessReason;

export async function findRecordsInReview(client: PoolClient, recordIds: readonly string[]): Promise<Set<string>> {
  const result = await client.query<{ record_id: string }>(
    `SELECT DISTINCT record_id FROM sync_entries
     WHERE outcome = 'needsReview' AND review_reason <> $2 AND record_id = ANY ($1::uuid[])`,
    [recordIds, harmlessReason],
  );
  return new Set(result.rows.map((row) => row.record_id));
}

export async function insertReceipts(
  client: PoolClient,
  restaurantId: string,
  items: readonly FingerprintedEntry[],
  results: readonly EntryResult[],
): Promise<void> {
  await client.query(
    `INSERT INTO sync_entries (restaurant_id, mutation_id, device_id, sequence, schema_version, kind, record_id,
                               fingerprint, entry, outcome, review_reason)
     SELECT $1, r.mutation_id, r.device_id, r.sequence, r.schema_version, r.kind, r.record_id,
            decode(r.fingerprint, 'hex'), r.entry, r.outcome, r.review_reason
     FROM unnest($2::uuid[], $3::uuid[], $4::bigint[], $5::integer[], $6::text[], $7::uuid[],
                 $8::text[], $9::json[], $10::text[], $11::text[])
       AS r (mutation_id, device_id, sequence, schema_version, kind, record_id,
             fingerprint, entry, outcome, review_reason)`,
    [
      restaurantId,
      items.map(({ entry }) => entry.mutationId),
      items.map(({ entry }) => entry.deviceId),
      items.map(({ entry }) => entry.sequence),
      items.map(({ entry }) => entry.schemaVersion),
      items.map(({ entry }) => entry.kind),
      items.map(({ entry }) => entry.recordId),
      items.map(({ fingerprint }) => fingerprint),
      items.map(({ entry }) => JSON.stringify(entry)),
      results.map((result) => result.outcome),
      results.map((result) => result.reviewReason),
    ],
  );
}

export async function updateDevice(
  client: PoolClient,
  deviceId: string,
  lastSequence: number,
  clockDifferenceSeconds: number,
): Promise<void> {
  await client.query(
    `UPDATE devices SET last_sequence = $2, last_seen_at = now(), clock_difference_seconds = $3 WHERE device_id = $1`,
    [deviceId, lastSequence, clockDifferenceSeconds],
  );
}
