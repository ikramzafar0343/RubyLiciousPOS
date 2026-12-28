import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createUuidV7, rupees } from '@ruby/business-rules';
import { phoneSyncStore } from '@ruby/mobile-backend';
import { cashier, hashPhonePin, manager, TestPhone } from '@ruby/mobile-backend/test-support';
import { makeOrder } from '@ruby/orders/test-support';
import { syncOnce, type SyncResult } from '@ruby/sync';
import { cookieOf, makeSetupCode } from './phoneRequests.ts';
import type { DayTotals, Shop } from './shop.ts';

export { cashier, manager };

/** A browser: it keeps the login cookie by itself and says that the page belongs to the server. */
class Browser {
  address: string;
  private cookie = '';

  constructor(address: string) {
    this.address = address;
  }

  readonly send = async (path: string, init: RequestInit): Promise<Response> => {
    const headers = { ...(init.headers as Record<string, string>), 'sec-fetch-site': 'same-origin' };
    const cookie = this.cookie === '' ? {} : { cookie: this.cookie };
    const response = await fetch(this.address + path, { ...init, headers: { ...headers, ...cookie } });
    this.cookie = cookieOf(response) || this.cookie;
    return response;
  };
}

/** A real phone app, without its screens, against the real API and the real database. */
export class ShopPhone {
  readonly phone: TestPhone;
  readonly browser: Browser;

  private constructor(phone: TestPhone, browser: Browser) {
    this.phone = phone;
    this.browser = browser;
  }

  /** Sets the phone up with a code, reads the staff, signs in and starts a shift. */
  static async open(shop: Shop, person = cashier): Promise<ShopPhone> {
    await addPhoneStaff(shop);
    const browser = new Browser(shop.address);
    const one = new ShopPhone(await TestPhone.install(browser.send), browser);
    one.phone.time = new Date();
    const ready = await one.phone.do('setUp', { code: await makeSetupCode(shop, 'phone') });
    assert.equal(ready.kind, 'ready');
    // From here on the test decides when the phone syncs.
    await one.phone.reopen();
    await one.syncAll();
    await one.phone.do('signIn', person);
    await one.phone.do('startShift', { shiftId: createUuidV7(new Date()), openingPaisa: rupees(5_000) });
    await one.syncAll();
    return one;
  }

  sync(address = this.browser.address, batchSize = 50): Promise<SyncResult> {
    this.browser.address = address;
    const { app } = this.phone;
    const signal = new AbortController().signal;
    return syncOnce({
      store: phoneSyncStore(app.database, app.now),
      cloud: app.cloud,
      signal,
      batchSize: () => batchSize,
    });
  }

  async syncAll(): Promise<void> {
    assert.deepEqual(await this.sync(), { kind: 'upToDate' });
  }

  async sell(count: number, changes?: Parameters<typeof makeOrder>[0]): Promise<string[]> {
    const orderIds: string[] = [];
    for (let index = 0; index < count; index += 1) {
      const order = makeOrder(changes);
      await this.phone.do('saveOrder', order);
      orderIds.push(order.orderId);
    }
    return orderIds;
  }

  async waiting(): Promise<number> {
    return (await this.phone.do('readStatus', null)).sync.waiting;
  }

  /** The same sums as `cloudTotals`, from the phone's own storage. */
  async totals(): Promise<DayTotals[]> {
    const orders = await this.phone.read((tables) => tables.all('orders'));
    const days = [...new Set(orders.map((order) => order.businessDate))].toSorted();
    const sum = (amounts: readonly number[]): number => amounts.reduce((total, amount) => total + amount, 0);
    return days.map((day) => {
      const list = orders.filter((order) => order.businessDate === day);
      return {
        day,
        orders: list.length,
        sales: sum(list.map(({ totals }) => totals.totalPaisa)),
        lines: sum(list.map(({ lines }) => lines.length)),
        paid: sum(list.flatMap(({ payments }) => payments.map(({ amountPaisa }) => amountPaisa))),
      };
    });
  }

  close(): Promise<void> {
    return this.phone.close();
  }
}

/** Gives the staff of the shop the PINs for phones, as a counter does. */
export async function addPhoneStaff(shop: Shop): Promise<void> {
  const people = await shop.cloud.rows<{ id: string }>('SELECT staff_id::text AS id FROM staff');
  if (!people.some(({ id }) => id === manager.staffId)) {
    await shop.cloud.addStaff(shop.restaurantId, manager.staffId, 'manager');
  }
  for (const { staffId, pin } of [cashier, manager]) {
    const { salt, hash } = hashPhonePin(pin);
    await shop.cloud.owner.query('UPDATE staff SET phone_pin_salt = $2, phone_pin_hash = $3 WHERE staff_id = $1', [
      staffId,
      Buffer.from(salt, 'hex'),
      Buffer.from(hash, 'hex'),
    ]);
  }
  // Every device reads the list again when its version changes.
  await shop.cloud.owner.query('UPDATE restaurants SET staff_version = $1', [randomBytes(32).toString('hex')]);
}
