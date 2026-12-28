import type { PhoneDevice, Settings } from '../connection/records.ts';
import type { Transaction } from '../connection/transaction.ts';

async function required<Name extends keyof Settings>(tables: Transaction, name: Name): Promise<Settings[Name]> {
  const value = await tables.setting(name);
  if (value === undefined) throw new Error(`The phone storage has no ${name}`);
  return value;
}

export const readDevice = (tables: Transaction): Promise<PhoneDevice> => required(tables, 'device');
export const readSync = (tables: Transaction): Promise<Settings['sync']> => required(tables, 'sync');

export async function changeSync(tables: Transaction, change: Partial<Settings['sync']>): Promise<void> {
  await tables.saveSetting('sync', { ...(await readSync(tables)), ...change });
}

export async function takeSequence(tables: Transaction): Promise<number> {
  const sequence = (await required(tables, 'lastSequence')) + 1;
  await tables.saveSetting('lastSequence', sequence);
  return sequence;
}

/** Numbers start at 1 again on every business day. */
export async function takeOrderNumber(tables: Transaction, date: string): Promise<number> {
  const numbers = await required(tables, 'orderNumbers');
  const number = (numbers[date] ?? 0) + 1;
  await tables.saveSetting('orderNumbers', { ...numbers, [date]: number });
  return number;
}
