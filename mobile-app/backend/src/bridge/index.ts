import type { DrawerMoney, Paisa } from '@ruby/business-rules';
import type { ManagerProof } from '@ruby/contracts';
import type { CashMovement, OrderLists, PaperKind, PrintRecord, SavedPayment, Staff } from '@ruby/mobile-database';
import type { MenuItem, NewOrderRequest, OrderChangeRequest, OrderView } from '@ruby/orders';
import type { Paper, PaperColumns } from '@ruby/receipt';
import type { ChangeOrderResult } from '../features/orders/changeOrder.ts';
import type { SaveOrderResult } from '../features/orders/saveNewOrder.ts';
import type { SetupResult } from '../features/setup/setUpPhone.ts';
import type { ClosedShift } from '../features/shifts/shifts.ts';
import type { SignInResult } from '../features/staff/staffSession.ts';

export type { ClosedShift, MenuItem, NewOrderRequest, OrderChangeRequest, OrderLists, OrderView };
export type { PaperKind, SaveOrderResult, SetupResult, SignInResult, Staff };

/** Which screen the phone must show first. `noStaff`: the restaurant has no staff yet, so a counter adds them. */
export type PhonePhase = 'setup' | 'firstSync' | 'noStaff' | 'locked' | 'startShift' | 'ready';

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
    readonly connection: 'connecting' | 'online' | 'offline';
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

/** What each action needs. */
export interface ActionInputs {
  readonly readStatus: null;
  /** The person used the screen. */
  readonly touch: null;
  /** The app came back to the front, or the connection may be back. */
  readonly wake: null;
  readonly setUp: { readonly code: string };
  readonly signIn: ManagerProof;
  readonly signOut: null;
  readonly startShift: { readonly shiftId: string; readonly openingPaisa: Paisa };
  readonly readShift: null;
  readonly moveCash: Omit<CashMovement, 'staffId' | 'movedAt'> & { readonly manager: ManagerProof | null };
  readonly closeShift: { readonly shiftId: string; readonly countedPaisa: Paisa };
  readonly readMenu: null;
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
  readonly signIn: SignInResult;
  readonly signOut: undefined;
  readonly startShift: undefined;
  readonly readShift: ShiftView;
  readonly moveCash: undefined;
  readonly closeShift: ClosedShift;
  readonly readMenu: readonly MenuItem[];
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
