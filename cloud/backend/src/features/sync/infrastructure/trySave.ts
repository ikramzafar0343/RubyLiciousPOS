import type { ReceivedEntry } from '@ruby/contracts';
import type { PoolClient } from 'pg';
import { isDataRefused } from '../../../platform/database.ts';

/** Who sent one entry, and the transaction that it is saved in. */
export interface Author {
  readonly client: PoolClient;
  readonly restaurantId: string;
  readonly entry: Omit<ReceivedEntry, 'kind' | 'payload'>;
}

const refusalReasons: Readonly<Record<string, string>> = {
  orders_pkey: 'orderAlreadyExists',
  orders_number_once: 'orderNumberAlreadyUsed',
  order_lines_pkey: 'lineAlreadyExists',
  payments_pkey: 'paymentAlreadyExists',
  refunds_pkey: 'refundAlreadyExists',
  shifts_pkey: 'shiftAlreadyExists',
  cash_movements_pkey: 'movementAlreadyExists',
  stock_movements_pkey: 'movementAlreadyExists',
  menu_items_pkey: 'changedElsewhere',
  stock_items_pkey: 'changedElsewhere',
  menu_items_name: 'nameUsed',
  stock_items_name: 'nameUsed',
};

/** Saves everything that `work` does, or nothing. Returns why it was refused, or null. */
export async function trySave(client: PoolClient, work: () => Promise<string | null>): Promise<string | null> {
  await client.query('SAVEPOINT one_try');
  let reason: string | null;
  try {
    reason = await work();
  } catch (error) {
    if (!isDataRefused(error)) throw error;
    reason = refusalReasons[error.constraint ?? ''] ?? 'databaseRefused';
  }
  if (reason !== null) await client.query('ROLLBACK TO SAVEPOINT one_try');
  await client.query('RELEASE SAVEPOINT one_try');
  return reason;
}
