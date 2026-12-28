import type { ActionName } from './schemas.ts';

const names: Readonly<Record<ActionName, true>> = {
  readStatus: true,
  touch: true,
  setUp: true,
  addFirstManager: true,
  signIn: true,
  signOut: true,
  startShift: true,
  readShift: true,
  moveCash: true,
  closeShift: true,
  readMenu: true,
  saveProduct: true,
  deleteProduct: true,
  savePicture: true,
  readCart: true,
  isOrderSaved: true,
  saveCart: true,
  saveOrder: true,
  readBoard: true,
  readOrder: true,
  searchOrders: true,
  changeOrder: true,
  readStock: true,
  saveStock: true,
  moveStock: true,
  deleteStock: true,
  readDashboard: true,
  readSettings: true,
  saveReceiptWords: true,
  savePrinterChoices: true,
  readActivity: true,
  saveStaff: true,
};

/** Kept apart from the schemas, so the preload script stays tiny. The compiler checks that none is missing. */
export const actionNames = Object.keys(names) as ActionName[];
