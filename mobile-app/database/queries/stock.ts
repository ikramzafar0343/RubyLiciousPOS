import type { ChangesResponse, StockItemSnapshot } from '@ruby/contracts';
import type { StockItem, StockItemRecord, StockMovementRecord } from '../connection/records.ts';
import type { Transaction } from '../connection/transaction.ts';
import { giveWay } from './names.ts';

export const maximumStockItems = 200;

const toItem = ({ stockItemId, name, unit, reorderBelow, amount }: StockItemRecord): StockItem => {
  return { stockItemId, name, unit, reorderBelow, amount };
};

export async function readStock(tables: Transaction): Promise<StockItem[]> {
  const items = (await tables.all('stockItems')).filter(({ isRemoved }) => !isRemoved);
  return items.map(toItem).toSorted((left, right) => left.name.localeCompare(right.name));
}

export async function findStockItem(tables: Transaction, stockItemId: string): Promise<StockItem | undefined> {
  const item = await tables.get('stockItems', stockItemId);
  return item && !item.isRemoved ? toItem(item) : undefined;
}

type StockDetails = Omit<StockItemRecord, 'amount'>;

/** The amount never comes from the outside: it is always the sum of the movements. */
async function putItem(tables: Transaction, details: StockDetails): Promise<void> {
  const saved = await tables.get('stockItems', details.stockItemId);
  await tables.put('stockItems', {
    ...details,
    amount: saved?.amount ?? (await sumOfMovements(tables, details.stockItemId)),
  });
}

/** A movement can be downloaded before its item. */
async function sumOfMovements(tables: Transaction, stockItemId: string): Promise<number> {
  const movements = await tables.find('stockMovements', 'stockItemId', stockItemId);
  return movements.reduce((sum, { changeAmount }) => sum + changeAmount, 0);
}

/** Saves what a person changed here, and gives back the cloud's version that this phone last read. */
export async function saveStockItem(tables: Transaction, item: StockItem, isRemoved: boolean): Promise<number> {
  const { stockItemId, name, unit, reorderBelow } = item;
  const cloudVersion = (await tables.get('stockItems', stockItemId))?.cloudVersion ?? 0;
  await putItem(tables, { stockItemId, name, unit, reorderBelow, isRemoved, cloudVersion });
  return cloudVersion;
}

/** Returns false when this exact movement was already saved, for example after a second tap. */
export async function insertStockMovement(tables: Transaction, movement: StockMovementRecord): Promise<boolean> {
  if (await tables.get('stockMovements', movement.movementId)) return false;
  await tables.add('stockMovements', movement);
  const item = await tables.get('stockItems', movement.stockItemId);
  if (item) await tables.put('stockItems', { ...item, amount: item.amount + movement.changeAmount });
  return true;
}

export async function applyStock(
  tables: Transaction,
  items: readonly StockItemSnapshot[],
  movements: ChangesResponse['stockMovements'],
): Promise<void> {
  // Removed items first, so their names are free for the others.
  for (const snapshot of items.toSorted((left, right) => Number(right.isRemoved) - Number(left.isRemoved))) {
    const { version, ...item } = snapshot;
    if (!item.isRemoved) await giveWay(tables, 'stockItems', item.name, item.stockItemId);
    await putItem(tables, { ...item, cloudVersion: version });
  }
  for (const { movementId, stockItemId, changeAmount, staffId, movedAt } of movements) {
    await insertStockMovement(tables, { movementId, stockItemId, changeAmount, staffId, movedAt, approvalId: null });
  }
}
