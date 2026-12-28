import { DatabaseError } from '../connection/databaseError.ts';
import type { SqliteDatabase } from '../connection/sqliteDatabase.ts';

export interface Device {
  readonly deviceId: string;
  readonly numberSeries: string;
  readonly dayEndMinutes: number;
  readonly restaurantName: string | null;
}

export function readDevice(database: SqliteDatabase): Device {
  const device = database
    .prepare(
      `SELECT device_id AS deviceId, number_series AS numberSeries, day_end_minutes AS dayEndMinutes,
                     restaurant_name AS restaurantName
              FROM device WHERE only_row = 1`,
    )
    .get() as Device | undefined;
  if (!device) throw new DatabaseError('deviceNotSetUp', 'This PC has not been set up yet');
  return device;
}

export function takeOrderNumber(database: SqliteDatabase, numberSeries: string, businessDate: string): number {
  const row = database
    .prepare(
      `INSERT INTO order_counters (number_series, business_date, last_number) VALUES (?, ?, 1)
              ON CONFLICT (number_series, business_date) DO UPDATE SET last_number = last_number + 1
              RETURNING last_number AS number`,
    )
    .get(numberSeries, businessDate) as { number: number };
  return row.number;
}

export function takeSyncSequence(database: SqliteDatabase): number {
  const row = database
    .prepare(
      `UPDATE device SET last_sync_sequence = last_sync_sequence + 1 WHERE only_row = 1
              RETURNING last_sync_sequence AS sequence`,
    )
    .get() as { sequence: number } | undefined;
  if (!row) throw new DatabaseError('deviceNotSetUp', 'This PC has not been set up yet');
  return row.sequence;
}
