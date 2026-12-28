import { businessDate, RuleError } from '@ruby/business-rules';
import type { ManagerProof } from '@ruby/contracts';
import {
  countOrders,
  findOrder,
  findSavedOrder,
  isDeviceSetUp,
  readActivity,
  readDevice,
  readFinishedOrders,
  readMenu,
  readOpenOrders,
  readPrinterChoices,
  readReceiptWords,
  readStock,
  readUnfinishedCart,
  saveCloudAddress,
  saveReceiptWords,
  saveUnfinishedCart,
  inTransaction,
  readCashMovements,
  readDrawerMoney,
  searchOrders,
} from '@ruby/desktop-database';
import type { ActionName } from '../bridge/index.ts';
import { deleteProduct, savePicture, saveProduct } from '../features/menu/menu.ts';
import { changeOrder } from '../features/orders/changeOrder.ts';
import { saveNewOrder } from '../features/orders/saveNewOrder.ts';
import { readDashboard } from '../features/reports/dashboard.ts';
import { readReview, settleReview } from '../features/review/review.ts';
import { startWithoutCloud } from '../features/setup/workAlone.ts';
import { setUpCounter } from '../features/setup/setUpCounter.ts';
import { endShift, moveCash, openDrawer, requireShift, startShift } from '../features/shifts/shifts.ts';
import { logActivity, type Actor } from '../features/staff/approval.ts';
import { deleteStock, moveStock, saveStock } from '../features/stock/stock.ts';
import { backupActions } from './backupActions.ts';
import type { CounterApp } from './counterApp.ts';
import { requirePermission, type Handler } from './handler.ts';
import { PinRefused } from './pinRefused.ts';
import { printerActions } from './printerActions.ts';
import { changeStaff } from './staffActions.ts';

type Handlers = { readonly [Name in ActionName]: Handler<Name> };

const pageSize = 20;
const boardLimit = 100;
const finishedLimit = 40;

/** Every action checks here who is signed in and what that person may do. The screen is never trusted. */
export const handlers: Handlers = {
  readStatus: (app) => app.status(),
  touch: (app) => {
    app.session.touch();
  },
  setUp: async (app, { address, code }) => {
    if (app.status().phase !== 'setup') throw new RuleError('setupNotPossible', 'This PC cannot be set up now');
    const { origin } = readCloudUrl(address);
    // Saved first. If the app stops after the setup, it must know that this PC has a cloud.
    saveCloudAddress(app.database, origin);
    const result = await setUpCounter(app.database, app.keeper, origin, code, app.closing.signal);
    if (result.kind === 'ready') await app.connect();
    return result;
  },
  startWithoutCloud: (app) => {
    if (app.status().phase !== 'setup') throw new RuleError('setupNotPossible', 'This PC cannot be set up now');
    startWithoutCloud(app.database, app.now());
  },
  connectLater: (app, { address, code }) => {
    requirePermission(app, 'manageSettings');
    return app.connectLater(readCloudUrl(address).origin, code);
  },
  ...backupActions,
  addFirstManager: (app, { pin, ...person }) => {
    if (!isDeviceSetUp(app.database)) throw new RuleError('deviceNotSetUp', 'Set up this PC first');
    return changeStaff(app, { ...person, role: 'manager', isActive: true, newPin: pin }, null);
  },
  signIn: (app, { staffId, pin }) => app.session.signIn(staffId, pin),
  signOut: (app) => {
    app.session.signOut();
  },

  startShift: (app, input) => {
    startShift(app.database, input, app.session.requireStaff(), app.now());
    app.tellShift();
    app.wakeSync();
  },
  readShift: (app) => {
    app.session.requireStaff();
    const shift = requireShift(app.database);
    return {
      shift,
      money: readDrawerMoney(app.database, shift.shiftId),
      movements: readCashMovements(app.database, shift.shiftId),
    };
  },
  moveCash: async (app, { manager, ...movement }) => {
    moveCash(app.database, movement, await actorOf(app, manager), app.now());
    app.wakeSync();
    app.wakePrinter();
  },
  openDrawer: async (app, { reason, manager }) => {
    openDrawer(app.database, reason, await actorOf(app, manager), app.now());
    app.wakePrinter();
  },
  closeShift: (app, input) => {
    const answer = endShift(app.database, input, app.session.requireStaff(), app.now());
    app.tellShift();
    app.wakeSync();
    app.wakePrinter();
    void app.backups?.make('shift');
    return answer;
  },

  readMenu: (app) => {
    app.session.requireStaff();
    return readMenu(app.database);
  },
  saveProduct: (app, item) => {
    saveProduct(app.database, item, app.session.requireStaff(), app.now());
    app.wakeSync();
  },
  deleteProduct: (app, { menuItemId }) => {
    deleteProduct(app.database, menuItemId, app.session.requireStaff(), app.now());
    app.wakeSync();
  },
  savePicture: (app, { image }) => ({
    pictureId: savePicture(app.database, image, app.session.requireStaff(), app.now()),
  }),

  readCart: (app) => {
    app.session.requireStaff();
    return readUnfinishedCart(app.database);
  },
  isOrderSaved: (app, { orderId }) => {
    app.session.requireStaff();
    return findSavedOrder(app.database, orderId) !== undefined;
  },
  saveCart: (app, { cart }) => {
    app.session.requireStaff();
    saveUnfinishedCart(app.database, cart);
  },
  saveOrder: (app, order) => {
    const { staffId } = app.session.requireStaff();
    requireShift(app.database);
    const result = saveNewOrder(app.database, order, staffId, app.now());
    // After a power cut between these two lines, the Sale screen sees that this order is already saved.
    saveUnfinishedCart(app.database, null);
    app.wakeSync();
    app.wakePrinter();
    return result;
  },
  readBoard: (app) => {
    app.session.requireStaff();
    const today = todayOf(app);
    return {
      open: readOpenOrders(app.database, boardLimit),
      finished: readFinishedOrders(app.database, today, finishedLimit),
      counts: countOrders(app.database, today),
    };
  },
  readOrder: (app, { orderId }) => {
    app.session.requireStaff();
    const order = findOrder(app.database, orderId);
    if (!order) throw new RuleError('orderNotFound', 'This order is not here any more');
    return order;
  },
  searchOrders: (app, search) => {
    app.session.requireStaff();
    return searchOrders(app.database, { ...search, text: search.text.trim(), limit: pageSize });
  },
  changeOrder: async (app, { change, manager }) => {
    const actor = await actorOf(app, manager);
    const result = changeOrder(app.database, change, actor, app.now(), app.isOnline());
    app.wakeSync();
    app.wakePrinter();
    return result;
  },
  readReview: (app) => {
    app.session.requireStaff();
    return readReview(app.database);
  },
  settleReview: (app, { mutationId, isMineUsed }) => {
    settleReview(app.database, mutationId, isMineUsed, app.session.requireStaff(), app.now());
    app.wakeSync();
  },

  readStock: (app) => {
    app.session.requireStaff();
    return readStock(app.database);
  },
  saveStock: async (app, { item, manager }) => {
    saveStock(app.database, item, await actorOf(app, manager), app.now());
    app.wakeSync();
  },
  moveStock: async (app, { manager, ...move }) => {
    moveStock(app.database, move, await actorOf(app, manager), app.now());
    app.wakeSync();
  },
  deleteStock: async (app, { stockItemId, manager }) => {
    deleteStock(app.database, stockItemId, await actorOf(app, manager), app.now());
    app.wakeSync();
  },

  readDashboard: (app, { period }) => {
    requirePermission(app, 'viewReports');
    return { ...readDashboard(app.database, period, app.now()), counts: countOrders(app.database, todayOf(app)) };
  },
  readSettings: (app) => {
    // A cashier needs the receipt words too, to show the receipt of an order.
    app.session.requireStaff();
    return { receipt: readReceiptWords(app.database), printer: readPrinterChoices(app.database) };
  },
  saveReceiptWords: (app, words) => {
    const staff = requirePermission(app, 'manageSettings');
    inTransaction(app.database, () => {
      saveReceiptWords(app.database, words);
      logActivity(app.database, staff, 'receiptChanged', staff.staffId, words.name, app.now());
    });
  },
  ...printerActions,
  readActivity: (app, { after }) => {
    requirePermission(app, 'viewReports');
    return readActivity(app.database, after, pageSize);
  },
  saveStaff: (app, { manager, ...form }) => {
    requirePermission(app, 'manageStaff');
    return changeStaff(app, form, manager);
  },
};

const todayOf = (app: CounterApp): string => businessDate(app.now(), readDevice(app.database).dayEndMinutes);

/** Checks the manager's PIN again for every action, also when it is only a repeat after a lost answer. */
async function actorOf(app: CounterApp, proof: ManagerProof | null): Promise<Actor> {
  const staff = app.session.requireStaff();
  if (!proof) return { staff, manager: null };
  const check = await app.session.checkManager(proof.staffId, proof.pin);
  if (check.kind !== 'right') throw new PinRefused(check.kind, check.waitSeconds);
  return { staff, manager: check.staff };
}

function readCloudUrl(typed: string): URL {
  const text = typed.trim();
  const url = URL.canParse(text) ? new URL(text) : null;
  if (!url || (url.protocol !== 'https:' && url.hostname !== '127.0.0.1')) {
    throw new RuleError('addressInvalid', 'The cloud address must start with https://');
  }
  return url;
}
