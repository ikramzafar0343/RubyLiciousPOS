import type { DrawerMoney, OrderTotals, Paisa, StaffRole } from '@ruby/business-rules';
import type {
  OrderChangeKind,
  OrderCreatedPayload,
  OrderLinePayload,
  PaymentPayload,
  RefundPayload,
  SavedPin,
  SyncEntry,
} from '@ruby/contracts';
import type { MenuItem } from '@ruby/orders';

export interface SavedPayment extends PaymentPayload {
  readonly takenBy: string;
  readonly takenAt: string;
  /** Null for money that another device took. */
  readonly shiftId: string | null;
}

export interface SavedRefund extends RefundPayload {
  readonly givenBy: string;
  readonly givenAt: string;
  readonly shiftId: string | null;
}

/** One order with everything that belongs to it, so it is always saved whole. */
export interface OrderRecord extends Omit<OrderCreatedPayload, 'payment' | 'shiftId' | 'totals'> {
  readonly orderId: string;
  /** Null for an order of another device. */
  readonly requestChecksum: string | null;
  readonly sourceDeviceId: string | null;
  readonly createdBy: string;
  readonly createdAt: string;
  readonly totals: OrderTotals;
  readonly payments: readonly SavedPayment[];
  readonly refunds: readonly SavedRefund[];
  readonly version: number;
  readonly cloudVersion: number;
  readonly editedAt: string | null;
  readonly isHidden: boolean;
  readonly reviewReason: string | null;
}

export interface OutboxRecord {
  readonly sequence: number;
  readonly mutationId: string;
  readonly recordId: string;
  /** Exactly what is sent. It never changes. */
  readonly entry: SyncEntry;
  readonly confirmedAt: string | null;
  readonly reviewReason: string | null;
  readonly needsReview: boolean;
  readonly lookedAt: string | null;
}

export interface OrderChangeRecord {
  readonly changeId: string;
  readonly requestChecksum: string;
  readonly orderId: string;
  readonly version: number;
  readonly kind: OrderChangeKind;
  readonly staffId: string;
  readonly approvalId: string | null;
  readonly reason: string | null;
  readonly before: unknown;
  readonly after: unknown;
  readonly changedAt: string;
}

export interface CashMovement {
  readonly movementId: string;
  readonly direction: 'in' | 'out';
  readonly amountPaisa: Paisa;
  readonly reason: string;
  readonly staffId: string;
  readonly movedAt: string;
}

export interface ShiftRecord {
  readonly shiftId: string;
  readonly openedBy: string;
  readonly openedAt: string;
  readonly openingPaisa: Paisa;
  readonly movements: readonly CashMovement[];
  /** Null while the shift is open. */
  readonly closed: {
    readonly closedBy: string;
    readonly closedAt: string;
    readonly countedPaisa: Paisa;
    readonly expectedPaisa: Paisa;
    readonly money: DrawerMoney;
  } | null;
}

export interface StaffRecord {
  readonly staffId: string;
  readonly name: string;
  readonly role: StaffRole;
  readonly isActive: boolean;
  readonly phonePin: SavedPin | null;
  readonly wrongPins: number;
  readonly lockedUntil: string | null;
}

export interface MenuRecord extends MenuItem {
  readonly position: number;
  readonly isRemoved: boolean;
  readonly cloudVersion: number;
}

export interface PictureRecord {
  readonly pictureId: string;
  readonly image: ArrayBuffer;
}

export interface ActivityRecord {
  readonly activityId: string;
  readonly action: string;
  readonly recordId: string;
  readonly staffId: string;
  readonly happenedAt: string;
  readonly detail: string;
}

export interface ApprovalRecord {
  readonly approvalId: string;
  readonly action: string;
  readonly recordId: string;
  readonly askedBy: string;
  readonly approvedBy: string;
  readonly reason: string | null;
  readonly approvedAt: string;
}

export type PaperKind = 'receipt' | 'kitchen_ticket' | 'test_page';

/** One paper that was sent to the Bluetooth printer, or that was going to be. */
export interface PrintRecord {
  readonly printJobId: string;
  readonly document: PaperKind;
  /** Null for a test page. */
  readonly orderId: string | null;
  readonly copyNumber: number;
  /** `sent` means only that the printer took the bytes. `unknown`: the connection was lost on the way (PRN-03). */
  readonly state: 'sending' | 'sent' | 'confirmed' | 'failed' | 'unknown';
  /** The items as they were then, so a later kitchen ticket can show only what changed (PRN-25). */
  readonly lines: readonly OrderLinePayload[];
  readonly createdAt: string;
}

export interface StockItem {
  readonly stockItemId: string;
  readonly name: string;
  readonly unit: string;
  /** Whole thousandths of the unit, as `amount`. */
  readonly reorderBelow: number;
  /** The sum of all movements of this item. */
  readonly amount: number;
}

export interface StockItemRecord extends StockItem {
  readonly isRemoved: boolean;
  readonly cloudVersion: number;
}

/** One change of an amount. It is only ever added. */
export interface StockMovementRecord {
  readonly movementId: string;
  readonly stockItemId: string;
  readonly changeAmount: number;
  readonly staffId: string;
  readonly approvalId: string | null;
  readonly movedAt: string;
}

/** What the restaurant writes on its receipts. */
export interface ReceiptWords {
  readonly name: string;
  readonly tagline: string;
  readonly address: string;
  readonly phone: string;
  readonly instagram: string;
  readonly message: string;
}

export interface PhoneDevice {
  readonly deviceId: string;
  readonly numberSeries: string;
  readonly dayEndMinutes: number;
  readonly restaurantName: string;
  /** Left out for a phone that the cloud knows. This one works without a cloud until somebody connects one. */
  readonly isAlone?: true;
}

/** Single values, each under its own name. */
export interface Settings {
  readonly device: PhoneDevice;
  readonly sync: {
    readonly feedPosition: number;
    readonly feedMark: string;
    readonly staffVersion: string;
    readonly lastSuccessAt: string | null;
    readonly clockDifferenceSeconds: number | null;
  };
  readonly lastSequence: number;
  /** The last order number of each business day that is still kept. */
  readonly orderNumbers: Readonly<Record<string, number>>;
  /** The cart that is open on the screen. The screens decide what is in it. */
  readonly cart: unknown;
  /** Letters in one line of the printer. */
  readonly printColumns: 42 | 48;
  /** Left out until a manager changes the words that come with the app. */
  readonly receiptWords: ReceiptWords;
}
