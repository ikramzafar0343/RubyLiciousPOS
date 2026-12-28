import type { SyncEntry } from '@ruby/contracts';
import type { SqliteDatabase } from '../connection/sqliteDatabase.ts';

export type PrintDocument = 'receipt' | 'kitchen_ticket';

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

export function insertPrintJob(
  database: SqliteDatabase,
  job: { printJobId: string; orderId: string; document: PrintDocument; createdAt: string },
): void {
  database
    .prepare(
      `INSERT INTO print_jobs (print_job_id, order_id, document, copy_number, state, created_at)
              VALUES (?, ?, ?, (SELECT coalesce(max(copy_number), 0) + 1 FROM print_jobs
                                WHERE order_id = ? AND document = ?), 'queued', ?)`,
    )
    .run(job.printJobId, job.orderId, job.document, job.orderId, job.document, job.createdAt);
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

/** Tickets and receipts that no printer has taken yet. */
export function countWaitingPrintJobs(database: SqliteDatabase): number {
  const row = database.prepare("SELECT count(*) AS total FROM print_jobs WHERE state = 'queued'").get();
  return (row as { total: number }).total;
}
