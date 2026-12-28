import type { SyncEntry } from '@ruby/contracts';
import type { SqliteDatabase } from '../connection/sqliteDatabase.ts';

export function insertActivity(
  database: SqliteDatabase,
  entry: {
    readonly activityId: string;
    readonly action: string;
    readonly recordId: string;
    readonly staffId: string;
    readonly happenedAt: string;
    /** A few words for the activity screen, such as an order number. Never a PIN, phone or address. */
    readonly detail?: string;
  },
): void {
  database
    .prepare(
      `INSERT INTO activity_log (activity_id, action, record_id, staff_id, happened_at, detail)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .run(entry.activityId, entry.action, entry.recordId, entry.staffId, entry.happenedAt, entry.detail ?? null);
}

export function insertSyncEntry(database: SqliteDatabase, entry: SyncEntry): void {
  database
    .prepare(
      `INSERT INTO sync_outbox (
                mutation_id, device_id, sequence, schema_version, kind, record_id, staff_id, occurred_at, payload
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      entry.mutationId,
      entry.deviceId,
      entry.sequence,
      entry.schemaVersion,
      entry.kind,
      entry.recordId,
      entry.staffId,
      entry.occurredAt,
      JSON.stringify(entry.payload),
    );
}
