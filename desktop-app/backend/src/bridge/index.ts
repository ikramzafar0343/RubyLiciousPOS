import type { Static } from 'typebox';
import type { DeepReadonly } from '@ruby/contracts';
import type { ActionResults } from './results.ts';
import type { actionInputs, ActionName } from './schemas.ts';

export type * from './results.ts';
export type { ActionName } from './schemas.ts';

export type ActionInput<Name extends ActionName> = Name extends 'savePicture'
  ? { readonly image: Uint8Array }
  : DeepReadonly<Static<(typeof actionInputs)[Name]>>;

/** A failed action always says why. `message` is plain English that can be shown. */
export type ActionAnswer<Value> =
  | { readonly ok: true; readonly value: Value }
  | {
      readonly ok: false;
      readonly code: string;
      readonly message: string;
      /** Set when a wrong PIN was typed. Zero when the person may try again now. */
      readonly waitSeconds: number;
    };

/** Everything the screen may ask of this PC. Each action has its own channel (ELE-02). */
export type CounterBridge = {
  readonly [Name in ActionName]: (input: ActionInput<Name>) => Promise<ActionAnswer<ActionResults[Name]>>;
} & {
  /** Calls `listener` after every change of status. Returns a function that stops it. */
  readonly onStatus: (listener: (status: ActionResults['readStatus']) => void) => () => void;
};
export { type OrderChangeRequest } from '../features/orders/orderChangeRequest.ts';
export { type NewOrderRequest } from '../features/orders/newOrderRequest.ts';
export type {
  ActivityRow,
  CashMovement,
  MenuItem,
  OrderedItem,
  OrderPlace,
  OrderView,
  PaperView,
  PrinterChoices,
  PrinterConnection,
  ReceiptWords,
  Staff,
  StageCount,
  StockItem,
} from '@ruby/desktop-database';
export type { PrinterStatus } from '../features/printing/printDesk.ts';
export type { ReviewItem, ReviewList } from '../features/review/review.ts';
export type { BackupPreview } from '../features/backup/restoreBackup.ts';
export type { BackupStatus } from '../features/backup/backups.ts';
export type { CashPoint, Dashboard, DashboardPeriod } from '../features/reports/dashboard.ts';
