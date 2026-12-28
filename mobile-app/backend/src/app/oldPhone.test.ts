import assert from 'node:assert/strict';
import { databaseName, type Transaction } from '@ruby/mobile-database';
import { migrations } from '@ruby/mobile-database/migrations';
import { makeOrder } from '@ruby/orders/test-support';
import { test } from 'vitest';
import { manager, TestPhone } from '../../test-support/testPhone.ts';

/** Makes the storage of a phone as the first version of the app left it, with the records of `from`. */
async function makeOldStorage(from: TestPhone, to: IDBFactory): Promise<void> {
  const request = to.open(databaseName, 1);
  request.onupgradeneeded = () => {
    if (request.transaction) migrations[0]?.(request.result, request.transaction);
  };
  await new Promise((resolve) => (request.onsuccess = resolve));
  const database = request.result;
  const names = [...database.objectStoreNames] as Array<Parameters<Transaction['all']>[0]>;
  const records = await from.read(async (tables) => {
    const found: Array<readonly [table: string, record: object, key?: string]> = [];
    for (const name of names.filter((table) => table !== 'settings')) {
      for (const record of await tables.all(name)) {
        const { moneyTimes, ...old } = record as { moneyTimes?: unknown };
        assert.equal(moneyTimes !== undefined, name === 'orders');
        found.push([name, old]);
      }
    }
    for (const name of ['device', 'sync', 'lastSequence', 'orderNumbers'] as const) {
      const value = (await tables.setting(name)) as object;
      found.push(['settings', name === 'sync' ? { ...value, feedPosition: 90, feedMark: 'mark' } : value, name]);
    }
    return found;
  });
  const writing = database.transaction(names, 'readwrite');
  for (const [table, record, key] of records) writing.objectStore(table).put(record, key);
  await new Promise((resolve) => (writing.oncomplete = resolve));
  database.close();
}

test('an update keeps every order and shift of the first version, and the new screens know them', async () => {
  const model = await TestPhone.selling(manager);
  const orders = [makeOrder(), makeOrder(), makeOrder({ payment: null })];
  for (const order of orders) await model.do('saveOrder', order);
  const phone = await TestPhone.install(undefined, (factory) => makeOldStorage(model, factory));
  await phone.do('signIn', manager);
  const status = await phone.do('readStatus', null);
  assert.deepEqual([status.phase, status.openOrders, status.sync.waiting], ['ready', 3, 4]);
  assert.deepEqual(await phone.do('readOrders', null), await model.do('readOrders', null));
  assert.deepEqual(await phone.do('readShift', null), await model.do('readShift', null));
  const dashboard = await phone.do('readDashboard', { period: 'today' });
  assert.ok(dashboard.cashPaisa > 0);
  assert.deepEqual(dashboard, await model.do('readDashboard', { period: 'today' }));
  // The next sync reads everything once more, because the first version left the stock out.
  assert.equal(status.sync.feedPosition, 0);
  await phone.do('saveOrder', makeOrder());
  assert.equal((await phone.do('readStatus', null)).openOrders, 4);
  await Promise.all([phone.close(), model.close()]);
});
