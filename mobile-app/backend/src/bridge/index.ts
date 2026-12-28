import type { DrawerMoney, Paisa } from '@ruby/business-rules';
import type { ManagerProof } from '@ruby/contracts';
import type {
  ActivityPlace,
  ActivityRow,
  CashMovement,
  OrderLists,
  PaperKind,
  PrintRecord,
  ReceiptWords,
  SavedPayment,
  Staff,
  StockItem,
} from '@ruby/mobile-database';
import type { MenuItem, NewOrderRequest, OrderChangeRequest, OrderView, StageCount } from '@ruby/orders';
import type { Paper, PaperColumns } from '@ruby/receipt';
import type { ChangeOrderResult } from '../features/orders/changeOrder.ts';
import type { SaveOrderResult } from '../features/orders/saveNewOrder.ts';
import type { Dashboard, DashboardPeriod } from '../features/reports/dashboard.ts';
import type { SetupResult } from '../features/setup/setUpPhone.ts';
import type { ClosedShift } from '../features/shifts/shifts.ts';
import type { SignInResult } from '../features/staff/staffSession.ts';

export type { ClosedShift, MenuItem, NewOrderRequest, OrderChangeRequest, OrderLists, OrderView };
export type { ActivityRow, Dashboard, DashboardPeriod, ReceiptWords, StageCount, StockItem };
export type { PaperKind, SaveOrderResult, SetupResult, SignInResult, Staff };

/**
 * Which screen the phone must show first. `noStaff`: the restaurant has no staff yet, so a counter adds them.
 * `firstManager`: the same on a phone that works alone, so the first manager is added here.
 */
export type PhonePhase = 'setup' | 'firstManager' | 'firstSync' | 'noStaff' | 'locked' | 'startShift' | 'ready';

export interface Person extends Staff {
  /** False for a person whose PIN was set before phones were supported. */
  readonly hasPin: boolean;
}

export interface PhoneStatus {
  readonly phase: PhonePhase;
  /** The number series of this phone, such as M1. */
  readonly phoneName: string | null;
  /** The present business date. */
  readonly today: string | null;
  readonly staff: Staff | null;
  readonly people: readonly Person[];
  readonly shift: { readonly shiftId: string; readonly openedAt: string; readonly openedByName: string } | null;
  readonly openOrders: number;
  readonly sync: {
    /** `none`: this phone works alone, without a cloud. */
    readonly connection: 'none' | 'connecting' | 'online' | 'offline';
    /** Why the last sync did not finish, or null. */
    readonly problem: string | null;
    /** Saved changes the cloud has not confirmed yet. */
    readonly waiting: number;
    readonly needsReview: number;
    /** Changes when something arrived from another device. */
    readonly feedPosition: number;
    readonly lastSuccessAt: string | null;
    readonly clockDifferenceSeconds: number | null;
  };
  readonly printer: {
    readonly columns: PaperColumns;
    /** Papers of which nobody knows if they came out. */
    readonly toCheck: number;
  };
  readonly storage: {
    /** False when Chrome may delete the data of this app by itself. */
    readonly isProtected: boolean;
    readonly freeMegabytes: number | null;
  };
}

export interface ShiftView {
  readonly shiftId: string;
  readonly openedAt: string;
  readonly openedByName: string;
  readonly money: DrawerMoney;
  /** The newest first. */
  readonly movements: ReadonlyArray<CashMovement & { readonly staffName: string }>;
}

/** One paper, as the screens show it. */
export interface PrintView extends Pick<PrintRecord, 'printJobId' | 'document' | 'orderId' | 'copyNumber' | 'state'> {
  readonly createdAt: string;
  readonly orderNumber: string | null;
}

export interface ReceiptFacts {
  readonly order: OrderView;
  readonly staffName: string;
  readonly payments: ReadonlyArray<Pick<SavedPayment, 'method' | 'amountPaisa' | 'tenderedPaisa'>>;
}

/** One person of a phone that works alone. */
export interface StaffForm extends Staff {
  readonly isActive: boolean;
  /** Null keeps the present PIN. */
  readonly newPin: string | null;
}

/** One step up or down of a stock amount. The same ID never counts twice. */
export interface StockMove {
  readonly movementId: string;
  readonly stockItemId: string;
  readonly changeAmount: number;
}

/** What each action needs. */
export interface ActionInputs {
  readonly readStatus: null;
  /** The person used the screen. */
  readonly touch: null;
  /** The app came back to the front, or the connection may be back. */
  readonly wake: null;
  readonly setUp: { readonly code: string };
  /** Starts selling on this phone without a cloud. */
  readonly startAlone: null;
  /** `manager` is null only for the first manager. */
  readonly saveStaff: { readonly form: StaffForm; readonly manager: ManagerProof | null };
  readonly signIn: ManagerProof;
  readonly signOut: null;
  readonly startShift: { readonly shiftId: string; readonly openingPaisa: Paisa };
  readonly readShift: null;
  readonly moveCash: Omit<CashMovement, 'staffId' | 'movedAt'> & { readonly manager: ManagerProof | null };
  readonly closeShift: { readonly shiftId: string; readonly countedPaisa: Paisa };
  readonly readMenu: null;
  readonly saveProduct: MenuItem;
  readonly deleteProduct: { readonly menuItemId: string };
  /** A small WebP picture. */
  readonly savePicture: { readonly image: Uint8Array };
  readonly readPicture: { readonly pictureId: string };
  readonly readStock: null;
  /** `item.amount` is what was counted now. */
  readonly saveStock: { readonly item: StockItem; readonly manager: ManagerProof | null };
  readonly moveStock: StockMove & { readonly manager: ManagerProof | null };
  readonly deleteStock: { readonly stockItemId: string; readonly manager: ManagerProof | null };
  readonly readDashboard: { readonly period: DashboardPeriod };
  /** `after` is the last row of the page before. */
  readonly readActivity: { readonly after: ActivityPlace | null };
  readonly readReceiptWords: null;
  readonly saveReceiptWords: ReceiptWords;
  readonly readCart: null;
  readonly saveCart: { readonly cart: unknown };
  readonly isOrderSaved: { readonly orderId: string };
  readonly saveOrder: NewOrderRequest;
  readonly readOrders: null;
  readonly readReview: null;
  readonly readOrder: { readonly orderId: string };
  readonly readReceipt: { readonly orderId: string };
  readonly changeOrder: { readonly change: OrderChangeRequest; readonly manager: ManagerProof | null };
  /** Saves the paper before anything is sent, and gives back its words. */
  readonly startPrint: {
    readonly printJobId: string;
    readonly document: PaperKind;
    readonly orderId: string | null;
  };
  readonly finishPrint: {
    readonly printJobId: string;
    readonly state: 'sent' | 'confirmed' | 'failed' | 'unknown';
  };
  /** The papers of one order, or without an order all papers to check. */
  readonly readPrints: { readonly orderId: string | null };
  readonly choosePaperWidth: { readonly columns: PaperColumns };
}

/** What each action gives back when it works. */
export interface ActionResults {
  readonly readStatus: PhoneStatus;
  readonly touch: undefined;
  readonly wake: undefined;
  readonly setUp: SetupResult;
  readonly startAlone: undefined;
  readonly saveStaff: undefined;
  readonly signIn: SignInResult;
  readonly signOut: undefined;
  readonly startShift: undefined;
  readonly readShift: ShiftView;
  readonly moveCash: undefined;
  readonly closeShift: ClosedShift;
  readonly readMenu: readonly MenuItem[];
  readonly saveProduct: undefined;
  readonly deleteProduct: undefined;
  readonly savePicture: { readonly pictureId: string };
  /** Null for a photo that did not arrive yet. */
  readonly readPicture: ArrayBuffer | null;
  readonly readStock: readonly StockItem[];
  readonly saveStock: undefined;
  readonly moveStock: undefined;
  readonly deleteStock: undefined;
  readonly readDashboard: Dashboard;
  /** The newest first, `activityPageSize` at a time. */
  readonly readActivity: readonly ActivityRow[];
  readonly readReceiptWords: ReceiptWords;
  readonly saveReceiptWords: undefined;
  readonly readCart: unknown;
  readonly saveCart: undefined;
  readonly isOrderSaved: boolean;
  readonly saveOrder: SaveOrderResult;
  readonly readOrders: OrderLists;
  /** Orders that a manager must look at. */
  readonly readReview: readonly OrderView[];
  readonly readOrder: OrderView;
  readonly readReceipt: ReceiptFacts;
  readonly changeOrder: ChangeOrderResult;
  readonly startPrint: { readonly paper: Paper; readonly columns: PaperColumns; readonly copyNumber: number };
  readonly finishPrint: undefined;
  readonly readPrints: readonly PrintView[];
  readonly choosePaperWidth: undefined;
}
export type ActionName = keyof ActionInputs;
export const activityPageSize = 20;

export type ActionAnswer<Value> =
  | { readonly ok: true; readonly value: Value }
  | { readonly ok: false; readonly code: string; readonly message: string; readonly waitSeconds: number };

/** From the page to the worker that keeps the data. */
export interface PageMessage {
  readonly id: number;
  readonly name: ActionName;
  readonly input: unknown;
}

/**
 * From the worker to the page. `openElsewhere`: the app is open in another window. `closed`: a newer version of
 * the app took over the data, so this window must be opened again. `noStorage`: the data cannot be opened.
 */
export type WorkerMessage =
  | { readonly kind: 'answer'; readonly id: number; readonly answer: ActionAnswer<unknown> }
  | { readonly kind: 'status'; readonly status: PhoneStatus }
  | { readonly kind: 'openElsewhere' | 'closed' }
  | { readonly kind: 'noStorage'; readonly message: string };
