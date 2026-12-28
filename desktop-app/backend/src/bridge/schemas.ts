import {
  closed,
  customerFields,
  dayDate,
  managerProofSchema,
  orderLineSchema,
  orderTypes,
  paisa,
  paymentSchema,
  text,
  textOrNull,
  utcTime,
  uuid,
  oneOf,
} from '@ruby/contracts';
import { maximumOrderLines, orderStages, sizeSets } from '@ruby/business-rules';
import { Type } from 'typebox';

const orNull = <Schema extends Parameters<typeof Type.Union>[0][number]>(schema: Schema) =>
  Type.Union([schema, Type.Null()]);

const nothing = Type.Null();
const manager = orNull(managerProofSchema);
const staffPin = Type.String({ pattern: '^[0-9]{1,12}$' });
const lines = Type.Array(orderLineSchema, { minItems: 1, maxItems: maximumOrderLines });
/** Amounts in thousandths of a unit. */
const stockAmount = Type.Integer({ minimum: 0, maximum: 1_000_000_000 });

const orderDetails = {
  orderId: uuid,
  orderType: oneOf(orderTypes),
  lines,
};
const newOrder = Type.Object(
  {
    ...orderDetails,
    ...customerFields,
    stage: oneOf(['held', 'kitchen']),
    discountPaisa: paisa,
    chargesPaisa: paisa,
    taxPaisa: paisa,
    payment: orNull(paymentSchema),
  },
  closed,
);
const orderChange = Type.Object(
  {
    ...orderDetails,
    tableName: customerFields.tableName,
    customerPhone: customerFields.customerPhone,
    deliveryAddress: customerFields.deliveryAddress,
    changeId: uuid,
    version: Type.Integer({ minimum: 1 }),
    stage: oneOf(orderStages),
    payment: orNull(paymentSchema),
    refund: orNull(Type.Object({ refundId: uuid, amountPaisa: paisa }, closed)),
    isDeleted: Type.Boolean(),
    isReviewed: Type.Boolean(),
    reason: textOrNull(100),
  },
  closed,
);
const menuItem = Type.Object(
  {
    menuItemId: uuid,
    category: text(40),
    heading: text(40),
    name: text(60),
    picture: Type.String({ pattern: '^[a-z0-9-]{1,40}$' }),
    sizeSet: oneOf(sizeSets),
    sauces: Type.Array(text(30), { maxItems: 8 }),
    isOnSale: Type.Boolean(),
    prices: Type.Array(orNull(paisa), { minItems: 1, maxItems: 5 }),
  },
  closed,
);
const stockItem = Type.Object(
  { stockItemId: uuid, name: text(40), unit: text(12), reorderBelow: stockAmount, amount: stockAmount },
  closed,
);
const staffForm = { staffId: uuid, name: text(60) };

/** What each action of the screen may send. The main process checks every message with these (ELE-08). */
export const actionInputs = {
  readStatus: nothing,
  touch: nothing,
  setUp: Type.Object({ address: text(200), code: text(40) }, closed),
  startWithoutCloud: nothing,
  /** Gives a cloud to a PC that worked alone. */
  connectLater: Type.Object({ address: text(200), code: text(40) }, closed),
  registerWithCode: Type.Object({ code: text(40) }, closed),
  listBackups: nothing,
  /** One of the listed backups, or null to choose a file in a Windows dialog. */
  openBackup: Type.Object({ name: textOrNull(60) }, closed),
  restoreBackup: Type.Object({ staffId: uuid, pin: staffPin }, closed),
  makeBackup: nothing,
  /** Opens the folder dialog of Windows, or stops making a second copy. */
  chooseBackupFolder: Type.Object({ isWanted: Type.Boolean() }, closed),
  addFirstManager: Type.Object({ ...staffForm, pin: staffPin }, closed),
  signIn: Type.Object({ staffId: uuid, pin: staffPin }, closed),
  signOut: nothing,
  startShift: Type.Object({ shiftId: uuid, openingPaisa: paisa }, closed),
  readShift: nothing,
  moveCash: Type.Object(
    {
      movementId: uuid,
      direction: oneOf(['in', 'out']),
      amountPaisa: paisa,
      reason: text(60),
      manager,
    },
    closed,
  ),
  closeShift: Type.Object({ shiftId: uuid, countedPaisa: paisa }, closed),
  readMenu: nothing,
  saveProduct: menuItem,
  deleteProduct: Type.Object({ menuItemId: uuid }, closed),
  savePicture: Type.Object({ image: Type.Unsafe<Uint8Array>({}) }, closed),
  readCart: nothing,
  /** Tells after a restart whether the unfinished cart was saved as an order just before it. */
  isOrderSaved: Type.Object({ orderId: uuid }, closed),
  /** The Sale screen owns the shape of its cart. The PC only keeps it, so it is limited by size alone. */
  saveCart: Type.Object({ cart: Type.Unsafe<unknown>({}) }, closed),
  saveOrder: newOrder,
  readBoard: nothing,
  readOrder: Type.Object({ orderId: uuid }, closed),
  searchOrders: Type.Object(
    {
      text: Type.String({ maxLength: 40 }),
      payment: oneOf(['all', 'paid', 'unpaid']),
      after: orNull(Type.Object({ businessDate: dayDate, createdAt: utcTime, orderId: uuid }, closed)),
    },
    closed,
  ),
  changeOrder: Type.Object({ change: orderChange, manager }, closed),
  readReview: nothing,
  /** For an edit that lost to another counter, or for work that the cloud did not take. */
  settleReview: Type.Object({ mutationId: uuid, isMineUsed: Type.Boolean() }, closed),
  readStock: nothing,
  saveStock: Type.Object({ item: stockItem, manager }, closed),
  moveStock: Type.Object(
    {
      movementId: uuid,
      stockItemId: uuid,
      changeAmount: Type.Integer({ minimum: -1_000_000_000, maximum: 1_000_000_000 }),
      manager,
    },
    closed,
  ),
  deleteStock: Type.Object({ stockItemId: uuid, manager }, closed),
  readDashboard: Type.Object({ period: oneOf(['today', 'week']) }, closed),
  readSettings: nothing,
  saveReceiptWords: Type.Object(
    {
      name: text(40),
      tagline: Type.String({ maxLength: 60 }),
      address: Type.String({ maxLength: 120 }),
      phone: Type.String({ maxLength: 40 }),
      instagram: Type.String({ maxLength: 40 }),
      message: Type.String({ maxLength: 60 }),
    },
    closed,
  ),
  savePrinterChoices: Type.Object(
    {
      connection: oneOf(['usb', 'network', 'bluetooth']),
      printerName: textOrNull(220),
      address: textOrNull(21),
      columns: Type.Union([Type.Literal(42), Type.Literal(48)]),
      printsReceipt: Type.Boolean(),
      printsKitchenTicket: Type.Boolean(),
      printsShiftReport: Type.Boolean(),
      opensDrawer: Type.Boolean(),
    },
    closed,
  ),
  listPrinters: nothing,
  printTestPage: nothing,
  printPaper: Type.Object({ orderId: uuid, document: oneOf(['receipt', 'kitchen_ticket']) }, closed),
  readPapers: Type.Object({ orderId: uuid }, closed),
  readPapersToCheck: nothing,
  settlePaper: Type.Object({ printJobId: uuid, answer: oneOf(['printed', 'printAgain', 'notNeeded']) }, closed),
  openDrawer: Type.Object({ reason: text(60), manager }, closed),
  readActivity: Type.Object({ after: orNull(Type.Object({ activityId: uuid, happenedAt: utcTime }, closed)) }, closed),
  saveStaff: Type.Object(
    {
      ...staffForm,
      role: oneOf(['cashier', 'manager']),
      isActive: Type.Boolean(),
      newPin: orNull(staffPin),
      manager: managerProofSchema,
    },
    closed,
  ),
} as const;

export type ActionName = keyof typeof actionInputs;
