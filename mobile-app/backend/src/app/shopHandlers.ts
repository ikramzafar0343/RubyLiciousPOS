import { checkPermission, RuleError, type StaffAction } from '@ruby/business-rules';
import { read, readActivity, readMenu, readStock, type Staff } from '@ruby/mobile-database';
import { activityPageSize } from '../bridge/index.ts';
import { deleteProduct, savePicture, saveProduct } from '../features/menu/menu.ts';
import { readReceiptWords, saveReceiptWords } from '../features/printing/receiptWords.ts';
import { readDashboard } from '../features/reports/dashboard.ts';
import { deleteStock, moveStock, saveStock } from '../features/stock/stock.ts';
import { actorOf } from './actorOf.ts';
import type { Handlers } from './handlers.ts';
import type { PhoneApp } from './phoneApp.ts';

type ShopActions =
  | 'readMenu'
  | 'saveProduct'
  | 'deleteProduct'
  | 'savePicture'
  | 'readPicture'
  | 'readStock'
  | 'saveStock'
  | 'moveStock'
  | 'deleteStock'
  | 'readDashboard'
  | 'readActivity'
  | 'readReceiptWords'
  | 'saveReceiptWords';

/** The menu, the stock and the reports: everything about the shop that is not a sale. */
export const shopHandlers: Pick<Handlers, ShopActions> = {
  readMenu: async (app) => {
    await app.session.requireStaff();
    return read(app.database, readMenu);
  },
  saveProduct: async (app, item) => {
    await saveProduct(app.database, item, await app.session.requireStaff(), app.now());
    app.wakeSync();
    return undefined;
  },
  deleteProduct: async (app, { menuItemId }) => {
    await deleteProduct(app.database, menuItemId, await app.session.requireStaff(), app.now());
    app.wakeSync();
    return undefined;
  },
  savePicture: async (app, { image }) => {
    const pictureId = await savePicture(app.database, image, await app.session.requireStaff(), app.now());
    app.wakeSync();
    return { pictureId };
  },
  readPicture: async (app, { pictureId }) => {
    await app.session.requireStaff();
    return read(app.database, async (tables) => (await tables.get('pictures', pictureId))?.image ?? null);
  },

  readStock: async (app) => {
    await app.session.requireStaff();
    return read(app.database, readStock);
  },
  saveStock: async (app, { item, manager }) => {
    await saveStock(app.database, item, await actorOf(app, manager), app.now());
    app.wakeSync();
    return undefined;
  },
  moveStock: async (app, { manager, ...move }) => {
    await moveStock(app.database, move, await actorOf(app, manager), app.now());
    app.wakeSync();
    return undefined;
  },
  deleteStock: async (app, { stockItemId, manager }) => {
    await deleteStock(app.database, stockItemId, await actorOf(app, manager), app.now());
    app.wakeSync();
    return undefined;
  },

  readDashboard: async (app, { period }) => {
    await requirePermission(app, 'viewReports');
    return read(app.database, (tables) => readDashboard(tables, period, app.now()));
  },
  readActivity: async (app, { after }) => {
    await requirePermission(app, 'viewReports');
    return read(app.database, (tables) => readActivity(tables, after, activityPageSize));
  },
  // A cashier needs the words too, to show the receipt of an order.
  readReceiptWords: async (app) => {
    await app.session.requireStaff();
    return read(app.database, readReceiptWords);
  },
  saveReceiptWords: async (app, words) => {
    await saveReceiptWords(app.database, words, await app.session.requireStaff(), app.now());
    return undefined;
  },
};

async function requirePermission(app: PhoneApp, action: StaffAction): Promise<Staff> {
  const staff = await app.session.requireStaff();
  if (checkPermission(staff.role, action) !== 'allowed') {
    throw new RuleError('staffNotAllowed', 'Only a manager can do this');
  }
  return staff;
}
