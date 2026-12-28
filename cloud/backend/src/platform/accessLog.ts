import type { PoolClient } from 'pg';

export type AccessAction =
  | 'pinWrong'
  | 'pinLocked'
  | 'staffAdded'
  | 'staffChanged'
  | 'pinChanged'
  | 'setupCodeMade'
  | 'deviceAdded'
  | 'deviceBlocked'
  | 'deviceRestored';

/** Written in the same transaction as the action it describes (SEC-18). Never holds a PIN or a code. */
export async function logAccess(
  client: PoolClient,
  entry: {
    restaurantId: string;
    action: AccessAction;
    staffId: string | null;
    deviceId: string | null;
    recordId: string | null;
  },
): Promise<void> {
  await client.query(
    'INSERT INTO access_log (restaurant_id, action, staff_id, device_id, record_id) VALUES ($1, $2, $3, $4, $5)',
    [entry.restaurantId, entry.action, entry.staffId, entry.deviceId, entry.recordId],
  );
}
