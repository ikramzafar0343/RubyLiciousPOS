import { writeSync } from 'node:fs';
import { saveNewOrder } from '../src/features/orders/saveNewOrder.ts';
import { makeOrder, openTestDatabase, testStaffId } from './orderFixtures.ts';

/** Run by the crash test. Prints each order ID only after it is saved, until the process is killed. */
const database = openTestDatabase(process.argv[2] as string);
for (;;) {
  const order = makeOrder();
  saveNewOrder(database, order, testStaffId, new Date());
  writeSync(1, `${order.orderId}\n`);
}
