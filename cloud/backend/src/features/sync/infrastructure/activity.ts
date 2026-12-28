import type { StaffAction } from '@ruby/business-rules';
import type { EntryPayloads } from '@ruby/contracts';
import type { PoolClient } from 'pg';
import type { Author } from './trySave.ts';

export interface NewActivity {
  readonly mutationId: string;
  readonly action: string;
  readonly recordId: string;
  readonly staffId: string;
  readonly deviceId: string;
  readonly occurredAt: string;
}

export async function insertActivity(
  client: PoolClient,
  restaurantId: string,
  rows: readonly NewActivity[],
): Promise<void> {
  await client.query(
    `INSERT INTO activity_log (restaurant_id, mutation_id, action, record_id, staff_id, device_id, happened_at)
     SELECT $1, "mutationId", action, "recordId", "staffId", "deviceId", "occurredAt"
     FROM json_to_recordset($2::json) AS a (
       "mutationId" uuid, action text, "recordId" uuid, "staffId" uuid, "deviceId" uuid, "occurredAt" timestamptz)`,
    [restaurantId, JSON.stringify(rows)],
  );
}

/**
 * Saves a manager's yes. One yes may belong to two entries of one action, such as a new name and a new amount of
 * the same stock item. Used for any other record it is refused (SEC-15).
 */
export async function saveApproval(
  { client, restaurantId, entry }: Author,
  action: StaffAction,
  approval: EntryPayloads['orderChanged']['approval'],
): Promise<string | null> {
  if (approval === null) return null;
  const added = await client.query(
    `INSERT INTO approvals (restaurant_id, approval_id, action, record_id, asked_by, approved_by, device_id, approved_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) ON CONFLICT (restaurant_id, approval_id) DO NOTHING`,
    [
      restaurantId,
      approval.approvalId,
      action,
      entry.recordId,
      entry.staffId,
      approval.approvedBy,
      entry.deviceId,
      entry.occurredAt,
    ],
  );
  if (added.rowCount === 1) return null;
  const same = await client.query(
    `SELECT 1 FROM approvals WHERE approval_id = $1 AND record_id = $2 AND action = $3 AND approved_by = $4
       AND asked_by = $5 AND device_id = $6`,
    [approval.approvalId, entry.recordId, action, approval.approvedBy, entry.staffId, entry.deviceId],
  );
  return same.rowCount === 1 && action === 'changeStock' ? null : 'approvalReused';
}
