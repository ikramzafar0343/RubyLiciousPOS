import { numberedName } from '@ruby/business-rules';
import type { Transaction } from '../connection/transaction.ts';

type NamedTable = 'menuItems' | 'stockItems';
const maximumLengths = { menuItems: 60, stockItems: 40 } as const;

interface NamedRecord {
  readonly name: string;
  readonly isRemoved: boolean;
}

/** Everything in the list except one record. */
async function readOthers(tables: Transaction, table: NamedTable, ownId: string): Promise<NamedRecord[]> {
  if (table === 'menuItems') {
    return (await tables.all(table)).filter((item) => !item.isRemoved && item.menuItemId !== ownId);
  }
  return (await tables.all(table)).filter((item) => !item.isRemoved && item.stockItemId !== ownId);
}

const isSame = (left: string, right: string): boolean => left.toLowerCase() === right.toLowerCase();

export const isNameUsed = async (
  tables: Transaction,
  table: NamedTable,
  name: string,
  ownId: string,
): Promise<boolean> => (await readOthers(tables, table, ownId)).some((item) => isSame(item.name, name));

/** Another item here still has this name. It gets a number, as the cloud gives it too. */
export async function giveWay(tables: Transaction, table: NamedTable, name: string, ownId: string): Promise<void> {
  const others = await readOthers(tables, table, ownId);
  const names = new Set(others.map((item) => item.name.toLowerCase()));
  for (const item of others.filter((other) => isSame(other.name, name))) {
    let copy = 2;
    while (names.has(numberedName(name, copy, maximumLengths[table]).toLowerCase())) copy += 1;
    const newName = numberedName(name, copy, maximumLengths[table]);
    names.add(newName.toLowerCase());
    await tables.put(table, { ...item, name: newName } as never);
  }
}
