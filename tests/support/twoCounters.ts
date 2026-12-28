import assert from 'node:assert/strict';
import { createUuidV7, rupees } from '@ruby/business-rules';
import { saveNewOrder } from '@ruby/desktop-backend';
import { makeOrder, testCashier, testManager } from '@ruby/desktop-backend/test-support';
import { changeOrder, startShift, type OrderChangeRequest } from '@ruby/desktop-backend/test-support/actions';
import { findOrder, type OrderView } from '@ruby/desktop-database';
import { roomyLimits, Shop, type Counter } from './shop.ts';

export const cashier = { staff: testCashier, manager: null };
export const manager = { staff: testManager, manager: null };
export const approved = { staff: testCashier, manager: testManager };
export const newId = (): string => createUuidV7(new Date());
export const cash = (amount: number) => ({
  paymentId: newId(),
  method: 'cash' as const,
  amountPaisa: rupees(amount),
  tenderedPaisa: rupees(amount),
  reference: null,
});
export const refund = (amount: number) => ({ refundId: newId(), amountPaisa: rupees(amount) });

/** Two counters of one restaurant, each with an open shift. They meet only when `syncAll` runs. */
export class TwoCounters {
  readonly shop: Shop;
  readonly first: Counter;
  readonly second: Counter;

  private constructor(shop: Shop, first: Counter, second: Counter) {
    this.shop = shop;
    this.first = first;
    this.second = second;
  }

  static async open(): Promise<TwoCounters> {
    const shop = await Shop.open(roomyLimits);
    await shop.cloud.addStaff(shop.restaurantId, testManager.staffId, 'manager');
    const two = new TwoCounters(shop, await shop.addCounter('D1'), await shop.addCounter('D2'));
    for (const counter of [two.first, two.second]) {
      counter.database
        .prepare("INSERT INTO staff (staff_id, name, role, is_active) VALUES (?, 'Test manager', 'manager', 1)")
        .run(testManager.staffId);
      startShift(counter.database, { shiftId: newId(), openingPaisa: rupees(5_000) }, testCashier, new Date());
    }
    return two;
  }

  async sync(counter: Counter, batchSize = 50): Promise<void> {
    assert.deepEqual(await counter.sync(this.shop.address, batchSize), { kind: 'upToDate' });
  }

  /** The first counter always reaches the cloud before the second. */
  async syncAll(): Promise<void> {
    for (const counter of [this.first, this.second, this.first]) await this.sync(counter);
  }

  /** An order of the first counter that both counters know. */
  async sharedOrder(changes: Parameters<typeof makeOrder>[0] = {}): Promise<string> {
    const order = makeOrder(changes);
    saveNewOrder(this.first.database, order, testCashier.staffId, new Date());
    await this.syncAll();
    return order.orderId;
  }

  close(): Promise<void> {
    return this.shop.close();
  }
}

export function read(counter: Counter, orderId: string): OrderView {
  const order = findOrder(counter.database, orderId);
  assert.ok(order);
  return order;
}

export function change(
  counter: Counter,
  orderId: string,
  changes: Partial<OrderChangeRequest>,
  actor: Parameters<typeof changeOrder>[2] = approved,
  isOnline = true,
): void {
  const { version, stage, orderType, tableName, customerPhone, deliveryAddress, lines } = read(counter, orderId);
  const present = { orderId, version, stage, orderType, tableName, customerPhone, deliveryAddress, lines };
  const nothing = { payment: null, refund: null, isDeleted: false, isReviewed: false, reason: 'Test reason' };
  changeOrder(counter.database, { ...present, ...nothing, changeId: newId(), ...changes }, actor, new Date(), isOnline);
}
