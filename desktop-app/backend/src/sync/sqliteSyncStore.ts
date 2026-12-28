import { createHash } from 'node:crypto';
import { canonicalJson, type ChangesResponse, type StaffList } from '@ruby/contracts';
import {
  addPeople,
  applyMenuItems,
  applyOrder,
  applyStaffList,
  applyStock,
  confirmEntry,
  hasUnsentEntry,
  inTransaction,
  readDevice,
  readEntriesFrom,
  readFeedPlace,
  readLastSequence,
  readMissingPictures,
  readPreviousDevices,
  readStaffVersion,
  readWaitingEntries,
  saveClockDifference,
  saveFeedPlace,
  saveMenuPicture,
  saveSyncSuccess,
  type SqliteDatabase,
} from '@ruby/desktop-database';
import type { SyncStore } from '@ruby/sync';

const now = (): string => new Date().toISOString();

/** What sync needs from the database of this PC. */
export const sqliteSyncStore = (database: SqliteDatabase): SyncStore<StaffList> => ({
  deviceIds: () => [...readPreviousDevices(database).reverse(), readDevice(database)].map(({ deviceId }) => deviceId),
  waitingEntries: (deviceId, limit) => readWaitingEntries(database, deviceId, limit),
  entriesFrom: (deviceId, sequence, limit) => readEntriesFrom(database, deviceId, sequence, limit),
  lastSequence: (deviceId) => readLastSequence(database, deviceId),
  saveAnswer: ({ results, clockDifferenceSeconds }) => {
    const confirmedAt = now();
    inTransaction(database, () => {
      for (const result of results) confirmEntry(database, result, confirmedAt);
      saveClockDifference(database, clockDifferenceSeconds);
    });
  },
  feedPlace: () => readFeedPlace(database),
  saveFeedPlace: (place) => saveFeedPlace(database, place),
  savePage: (page) => inTransaction(database, () => savePage(database, page)),
  staffVersion: () => readStaffVersion(database),
  saveStaff: (list) => applyStaffList(database, list),
  missingPictures: () => readMissingPictures(database),
  savePicture: (pictureId, base64) => saveMenuPicture(database, pictureId, Buffer.from(base64, 'base64'), now()),
  saveSuccess: () => saveSyncSuccess(database, now()),
});

function savePage(database: SqliteDatabase, page: ChangesResponse): boolean {
  const recordIds = [
    ...page.orders.map((order) => order.orderId),
    ...page.menuItems.map((item) => item.menuItemId),
    ...page.stockItems.map((item) => item.stockItemId),
  ];
  if (hasUnsentEntry(database, recordIds)) return false;
  addPeople(database, page.people);
  for (const order of page.orders) {
    applyOrder(database, order, createHash('sha256').update(canonicalJson(order)).digest('hex'));
  }
  applyMenuItems(database, page.menuItems);
  applyStock(database, page.stockItems, page.stockMovements);
  saveFeedPlace(database, { position: page.nextPosition, mark: page.nextMark });
  return true;
}
