import { createCloudClient, startSyncWorker } from '@ruby/desktop-backend';
import { openDatabase, readSyncStatus } from '@ruby/desktop-database';

/** Run by the restart test: the counter's sync alone, until everything is sent and it holds the wanted number of
 * orders, or until the process is killed. */
const [path, address, wantedOrders] = process.argv.slice(2) as [string, string, string];
const credential = process.env['TEST_DEVICE_LOGIN'] ?? '';
const database = openDatabase(path);
const worker = startSyncWorker(database, createCloudClient(address, credential));
const check = setInterval(() => {
  const { total } = database.prepare('SELECT count(*) AS total FROM orders').get() as { total: number };
  if (readSyncStatus(database).waiting > 0 || total < Number(wantedOrders)) return;
  clearInterval(check);
  void worker.stop().then(() => database.close());
}, 20);
