import type { OrderStage, Paisa, SizeSet } from '@ruby/business-rules';
import type { OrderLinePayload, OrderType } from '@ruby/contracts';

/** An order as a counter or a phone shows it. Both read it from their own database. */
export interface OrderView {
  readonly orderId: string;
  readonly orderNumber: string;
  readonly businessDate: string;
  readonly createdAt: string;
  readonly orderType: OrderType;
  readonly stage: OrderStage;
  readonly tableName: string | null;
  readonly customerName: string | null;
  readonly customerPhone: string | null;
  readonly deliveryAddress: string | null;
  readonly discountPaisa: Paisa;
  readonly chargesPaisa: Paisa;
  readonly taxPaisa: Paisa;
  readonly totalPaisa: Paisa;
  /** Money received less money given back. */
  readonly keptPaisa: Paisa;
  readonly refundedPaisa: Paisa;
  readonly version: number;
  readonly editedAt: string | null;
  /** False for an order made on another device. Without internet only that device may edit it (SYN-16). */
  readonly isFromHere: boolean;
  /** True until the cloud has confirmed that it has this order. */
  readonly isWaitingToSync: boolean;
  /** Why a person must look at this order, or null. */
  readonly reviewReason: string | null;
  readonly cloudVersion: number;
  readonly lines: readonly OrderLinePayload[];
}

export interface MenuItem {
  readonly menuItemId: string;
  readonly category: string;
  readonly heading: string;
  readonly name: string;
  readonly picture: string;
  readonly sizeSet: SizeSet;
  readonly sauces: readonly string[];
  readonly isOnSale: boolean;
  /** One price for each size of the set. Null when the price is not set yet. */
  readonly prices: ReadonlyArray<Paisa | null>;
}

/** How many orders of one stage there are, and their money. */
export interface StageCount {
  readonly stage: OrderStage;
  readonly isPaid: boolean;
  readonly orders: number;
  readonly totalPaisa: Paisa;
  readonly keptPaisa: Paisa;
}
