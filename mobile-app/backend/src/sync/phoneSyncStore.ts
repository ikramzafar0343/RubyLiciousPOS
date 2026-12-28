import { businessDate, daysBefore } from '@ruby/business-rules';
import type { ChangesResponse, PhoneStaffList } from '@ruby/contracts';
import {
  addPeople,
  applyMenuItems,
  applyOrder,
  applyStaffList,
  applyStock,
  changeSync,
  confirmEntry,
  isTooOld,
  isWaiting,
  read,
  readDevice,
  readEntriesFrom,
  readMissingPictures,
  readSync,
  readWaitingEntries,
  write,
  type Transaction,
} from '@ruby/mobile-database';
import type { SyncStore } from '@ruby/sync';

/** Finished orders stay on the phone for this many business days (PWA-28). */
export const keptDays = 7;

/** What sync needs from the database of this phone. */
export const phoneSyncStore = (database: IDBDatabase, now: () => Date): SyncStore<PhoneStaffList> => ({
  deviceIds: async () => [(await read(database, readDevice)).deviceId],
  waitingEntries: (_, limit) => read(database, (tables) => readWaitingEntries(tables, limit)),
  entriesFrom: (_, sequence, limit) => read(database, (tables) => readEntriesFrom(tables, sequence, limit)),
  lastSequence: () => read(database, async (tables) => (await tables.setting('lastSequence')) ?? null),
  saveAnswer: ({ results, clockDifferenceSeconds }) => {
    const confirmedAt = now().toISOString();
    return write(database, async (tables) => {
      for (const result of results) await confirmEntry(tables, result, confirmedAt);
      await changeSync(tables, { clockDifferenceSeconds });
    });
  },
  feedPlace: async () => {
    const { feedPosition, feedMark } = await read(database, readSync);
    return { position: feedPosition, mark: feedMark };
  },
  saveFeedPlace: ({ position, mark }) =>
    write(database, (tables) => changeSync(tables, { feedPosition: position, feedMark: mark })),
  savePage: (page) => write(database, (tables) => savePage(tables, page, now())),
  staffVersion: async () => (await read(database, readSync)).staffVersion,
  saveStaff: (list) => write(database, (tables) => applyStaffList(tables, list)),
  missingPictures: () => read(database, readMissingPictures),
  savePicture: (pictureId, base64) => {
    const image = Uint8Array.from(atob(base64), (letter) => letter.charCodeAt(0)).buffer;
    return write(database, (tables) => tables.put('pictures', { pictureId, image }));
  },
  saveSuccess: () => write(database, (tables) => changeSync(tables, { lastSuccessAt: now().toISOString() })),
});

/** A sale can be saved between two requests, so the check and the saving are one transaction (SYN-12). */
async function savePage(tables: Transaction, page: ChangesResponse, now: Date): Promise<boolean> {
  const recordIds = [
    ...page.orders.map(({ orderId }) => orderId),
    ...page.menuItems.map(({ menuItemId }) => menuItemId),
    ...page.stockItems.map(({ stockItemId }) => stockItemId),
  ];
  for (const recordId of recordIds) if (await isWaiting(tables, recordId)) return false;

  const { deviceId, dayEndMinutes } = await readDevice(tables);
  const oldestDate = daysBefore(businessDate(now, dayEndMinutes), keptDays);
  await addPeople(tables, page.people);
  for (const order of page.orders) {
    const isKept = !isTooOld(order, oldestDate) || (await tables.get('orders', order.orderId)) !== undefined;
    if (isKept) await applyOrder(tables, order, deviceId);
  }
  await applyMenuItems(tables, page.menuItems);
  await applyStock(tables, page.stockItems, page.stockMovements);
  await changeSync(tables, { feedPosition: page.nextPosition, feedMark: page.nextMark });
  return true;
}
