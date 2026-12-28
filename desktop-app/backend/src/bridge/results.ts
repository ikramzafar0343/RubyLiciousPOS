import type { Paisa, DrawerMoney } from '@ruby/business-rules';
import type {
  ActivityRow,
  CashMovement,
  MenuItem,
  OpenShift,
  OrderView,
  PaperView,
  PrinterChoices,
  ReceiptWords,
  Staff,
  StageCount,
  StockItem,
} from '@ruby/desktop-database';
import type { BackupFile } from '../features/backup/backupFiles.ts';
import type { BackupStatus } from '../features/backup/backups.ts';
import type { BackupPreview } from '../features/backup/restoreBackup.ts';
import type { PrinterStatus } from '../features/printing/printDesk.ts';
import type { ReviewList } from '../features/review/review.ts';
import type { SyncResult } from '../sync/syncOnce.ts';
import type { Dashboard } from '../features/reports/dashboard.ts';
import type { SetupResult } from '../features/setup/setUpCounter.ts';
import type { StaffChangeResult } from '../features/staff/staffChanges.ts';
import type { SignInResult } from '../features/staff/staffSession.ts';

/** Which screen the counter must show first. */
export type CounterPhase = 'damaged' | 'setup' | 'firstSync' | 'firstManager' | 'locked' | 'startShift' | 'ready';

export interface CounterStatus {
  readonly phase: CounterPhase;
  readonly restaurantName: string | null;
  /** The number series of this PC, such as D1. */
  readonly counterName: string | null;
  /** The present business date. */
  readonly today: string | null;
  readonly staff: Staff | null;
  /** Everyone who can sign in here. */
  readonly people: readonly Staff[];
  readonly shift: OpenShift | null;
  readonly openOrders: number;
  readonly sync: {
    /** `none` means that this PC works alone until a cloud is connected. */
    readonly connection: 'connecting' | 'online' | 'offline' | 'none';
    /** Why the last sync did not finish, or null. */
    readonly problem: string | null;
    /** Saved changes the cloud has not confirmed yet. */
    readonly waiting: number;
    readonly needsReview: number;
    /** Changes when something arrived from another counter. */
    readonly feedPosition: number;
    readonly lastSuccessAt: string | null;
    readonly clockDifferenceSeconds: number | null;
  };
  readonly printer: PrinterStatus;
  readonly backup: BackupStatus | null;
}

export interface OrderBoard {
  readonly open: readonly OrderView[];
  /** The newest finished and cancelled orders of today. */
  readonly finished: readonly OrderView[];
  readonly counts: readonly StageCount[];
}

export interface ShiftView {
  readonly shift: OpenShift;
  readonly money: DrawerMoney;
  readonly movements: readonly CashMovement[];
}

/** What each action gives back when it works. */
export interface ActionResults {
  readonly readStatus: CounterStatus;
  readonly touch: undefined;
  readonly setUp: SetupResult;
  readonly startWithoutCloud: undefined;
  readonly connectLater: SyncResult;
  readonly registerWithCode: SyncResult;
  readonly listBackups: readonly BackupFile[];
  readonly openBackup: BackupPreview | null;
  readonly restoreBackup: SignInResult;
  readonly makeBackup: BackupStatus | null;
  readonly chooseBackupFolder: undefined;
  readonly addFirstManager: StaffChangeResult;
  readonly signIn: SignInResult;
  readonly signOut: undefined;
  readonly startShift: undefined;
  readonly readShift: ShiftView;
  readonly moveCash: undefined;
  readonly closeShift: { readonly differencePaisa: Paisa };
  readonly readMenu: readonly MenuItem[];
  readonly saveProduct: undefined;
  readonly deleteProduct: undefined;
  readonly savePicture: { readonly pictureId: string };
  readonly readCart: unknown;
  readonly isOrderSaved: boolean;
  readonly saveCart: undefined;
  readonly saveOrder: { readonly orderNumber: string; readonly totalPaisa: Paisa; readonly alreadySaved: boolean };
  readonly readBoard: OrderBoard;
  readonly readOrder: OrderView;
  readonly searchOrders: readonly OrderView[];
  readonly readReview: ReviewList;
  readonly settleReview: undefined;
  readonly changeOrder: { readonly orderNumber: string; readonly alreadySaved: boolean };
  readonly readStock: readonly StockItem[];
  readonly saveStock: undefined;
  readonly moveStock: undefined;
  readonly deleteStock: undefined;
  readonly readDashboard: Dashboard & { readonly counts: readonly StageCount[] };
  readonly readSettings: { readonly receipt: ReceiptWords; readonly printer: PrinterChoices };
  readonly saveReceiptWords: undefined;
  readonly savePrinterChoices: undefined;
  /** The names of the printers that are installed in Windows. */
  readonly listPrinters: readonly string[];
  readonly printTestPage: undefined;
  readonly printPaper: undefined;
  readonly readPapers: readonly PaperView[];
  readonly readPapersToCheck: readonly PaperView[];
  readonly settlePaper: undefined;
  readonly openDrawer: undefined;
  readonly readActivity: readonly ActivityRow[];
  readonly saveStaff: StaffChangeResult;
}
