import { moneyTimesOf } from '../queries/moneyTimes.ts';
import type { MenuRecord, OrderRecord, Settings } from '../connection/records.ts';
import type { TableName } from '../connection/transaction.ts';
import { firstMenu } from './firstMenu.ts';
import type { Paisa } from '@ruby/business-rules';

type Migration = (database: IDBDatabase, transaction: IDBTransaction) => void;

/** One step for each version. A step that reached a phone is never edited: add a new one at the end. */
export const migrations: readonly Migration[] = [createTables, addStockAndReports];

function createTables(database: IDBDatabase): void {
  const table = (name: TableName, keyPath: string | null): IDBObjectStore =>
    database.createObjectStore(name, keyPath === null ? {} : { keyPath });

  const orders = table('orders', 'orderId');
  orders.createIndex('businessDate', 'businessDate');
  // Fields that are left out are not in an index, so these stay small. `putOrder` and `putEntry` fill them.
  orders.createIndex('openSince', 'openSince');
  orders.createIndex('shiftIds', 'shiftIds', { multiEntry: true });
  orders.createIndex('inReview', 'inReview');

  const changes = table('orderChanges', 'changeId');
  changes.createIndex('changedAt', 'changedAt');

  const outbox = table('outbox', 'sequence');
  outbox.createIndex('mutationId', 'mutationId', { unique: true });
  outbox.createIndex('recordId', 'recordId');
  outbox.createIndex('waiting', 'waiting');
  outbox.createIndex('waitingRecord', 'waitingRecord');
  outbox.createIndex('refusedRecord', 'refusedRecord');
  outbox.createIndex('unseenRecord', 'unseenRecord');
  outbox.createIndex('confirmedAt', 'confirmedAt');

  const shifts = table('shifts', 'shiftId');
  // Unique, so there can never be two open shifts.
  shifts.createIndex('open', 'open', { unique: true });

  table('staff', 'staffId');
  table('pictures', 'pictureId');
  table('approvals', 'approvalId').createIndex('approvedAt', 'approvedAt');
  table('activity', 'activityId').createIndex('happenedAt', 'happenedAt');

  const prints = table('prints', 'printJobId');
  prints.createIndex('orderId', 'orderId');
  prints.createIndex('state', 'state');
  prints.createIndex('createdAt', 'createdAt');

  const menu = table('menuItems', 'menuItemId');
  menu.createIndex('position', 'position');
  firstMenu.forEach(([menuItemId, category, heading, name, picture, sizeSet, sauces, prices], index) => {
    const item: MenuRecord = {
      ...{ menuItemId, category, heading, name, picture, sizeSet, sauces },
      prices: prices as ReadonlyArray<Paisa | null>,
      isOnSale: true,
      isRemoved: false,
      cloudVersion: 0,
      position: (index + 1) * 10,
    };
    menu.add(item);
  });

  const settings = table('settings', null);
  const sync: Settings['sync'] = {
    feedPosition: 0,
    feedMark: '',
    staffVersion: '',
    lastSuccessAt: null,
    clockDifferenceSeconds: null,
  };
  settings.add(sync, 'sync');
  settings.add(0, 'lastSequence');
  settings.add({}, 'orderNumbers');
  settings.add(48, 'printColumns');
}

/** For the stock list, the dashboard and the activity list. Nothing that is saved is lost or changed. */
function addStockAndReports(database: IDBDatabase, transaction: IDBTransaction): void {
  database.createObjectStore('stockItems', { keyPath: 'stockItemId' });
  const movements = database.createObjectStore('stockMovements', { keyPath: 'movementId' });
  movements.createIndex('stockItemId', 'stockItemId');

  const orders = transaction.objectStore('orders');
  orders.createIndex('moneyTimes', 'moneyTimes', { multiEntry: true });
  const everyOrder = orders.openCursor();
  everyOrder.onsuccess = () => {
    const cursor = everyOrder.result;
    if (!cursor) return;
    const order = cursor.value as OrderRecord;
    cursor.update({ ...order, moneyTimes: moneyTimesOf(order) });
    cursor.continue();
  };

  // The first version of the app left the stock out of what it downloaded, so everything is read once more.
  const settings = transaction.objectStore('settings');
  const saved = settings.get('sync');
  saved.onsuccess = () => {
    settings.put({ ...(saved.result as Settings['sync']), feedPosition: 0, feedMark: '' }, 'sync');
  };
}
