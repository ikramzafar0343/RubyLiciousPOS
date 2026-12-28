import { mkdtempSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildServer, defaultLimits, type ServerSettings } from '@ruby/cloud-backend';
import { TestDatabase, type TestDevice } from '@ruby/cloud-database/test-support';
import { createCloudClient, saveNewOrder, syncOnce, type SyncResult } from '@ruby/desktop-backend';
import { makeOrder, readRows, testStaffId } from '@ruby/desktop-backend/test-support';
import { openDatabase, readSyncStatus, type SyncStatus } from '@ruby/desktop-database';

export type CounterDatabase = ReturnType<typeof openDatabase>;
export type CloudServer = ReturnType<typeof buildServer>;

/** A counter PC with its own database file. */
export class Counter {
  readonly device: TestDevice;
  readonly path: string;
  database: CounterDatabase;

  constructor(folder: string, device: TestDevice) {
    this.device = device;
    this.path = join(folder, `${device.numberSeries}.db`);
    this.database = openDatabase(this.path);
    this.database
      .prepare('INSERT INTO device (only_row, device_id, number_series, day_end_minutes) VALUES (1, ?, ?, 240)')
      .run(device.deviceId, device.numberSeries);
    this.database
      .prepare("INSERT INTO staff (staff_id, name, role, is_active) VALUES (?, 'Test cashier', 'cashier', 1)")
      .run(testStaffId);
  }

  sell(
    count: number,
    now: (index: number) => Date = () => new Date(),
    changes?: Parameters<typeof makeOrder>[0],
  ): void {
    for (let index = 0; index < count; index += 1) {
      saveNewOrder(this.database, makeOrder(changes), testStaffId, now(index));
    }
  }

  sync(address: string, batchSize = 50): Promise<SyncResult> {
    const cloud = createCloudClient(address, this.device.credential);
    return syncOnce({
      database: this.database,
      cloud,
      signal: new AbortController().signal,
      batchSize: () => batchSize,
    });
  }

  status(): SyncStatus {
    return readSyncStatus(this.database);
  }

  rows(sql: string): Array<Record<string, unknown>> {
    return readRows(this.database, sql);
  }

  /** Closes and opens the same file, as a restart of the app does. */
  restart(): void {
    this.database.close();
    this.database = openDatabase(this.path);
  }
}

/** One restaurant with a real PostgreSQL database, a real API on a real port and any number of counters. */
export class Shop {
  readonly cloud: TestDatabase;
  readonly restaurantId: string;
  server: CloudServer;
  address = '';
  /** The files of the phone app that this server gives out. */
  phoneApp: ServerSettings['phoneApp'];
  private readonly folder = mkdtempSync(join(tmpdir(), 'ruby-pos-shop-'));
  private readonly counters: Counter[] = [];

  private constructor(cloud: TestDatabase, restaurantId: string, settings: ServerSettings) {
    this.cloud = cloud;
    this.restaurantId = restaurantId;
    this.phoneApp = settings.phoneApp;
    this.server = buildServer(settings);
  }

  static async open(limits = defaultLimits, phoneApp: ServerSettings['phoneApp'] = null): Promise<Shop> {
    const cloud = await TestDatabase.create();
    const restaurantId = await cloud.addRestaurant();
    await cloud.addStaff(restaurantId, testStaffId);
    const shop = new Shop(cloud, restaurantId, { ...settingsFor(cloud, limits), phoneApp });
    await shop.listen(0);
    return shop;
  }

  get port(): number {
    return Number(new URL(this.address).port);
  }

  private async listen(port: number): Promise<void> {
    await this.server.listen({ host: '127.0.0.1', port });
    this.address = `http://127.0.0.1:${(this.server.server.address() as AddressInfo).port}`;
  }

  /** Cuts the internet: the server stops, and comes back at the same address with `reconnect`. */
  async disconnect(): Promise<void> {
    await this.server.close();
  }

  async reconnect(): Promise<void> {
    const { port } = this;
    this.server = buildServer({ ...settingsFor(this.cloud, roomyLimits), phoneApp: this.phoneApp });
    await this.listen(port);
  }

  async addCounter(numberSeries: string): Promise<Counter> {
    const counter = new Counter(this.folder, await this.cloud.addDevice(this.restaurantId, numberSeries));
    this.counters.push(counter);
    return counter;
  }

  async close(): Promise<void> {
    await this.server.close();
    for (const counter of this.counters) counter.database.close();
    await this.cloud.drop();
    rmSync(this.folder, { recursive: true });
  }
}

export function settingsFor(cloud: TestDatabase, limits = defaultLimits): ServerSettings {
  return {
    database: cloud.apiConnection(),
    poolSize: 10,
    trustedProxies: false,
    limits,
    phoneApp: null,
    logger: false,
  };
}

/** High enough that a test about something else never meets the limiter. */
export const roomyLimits = {
  perAddress: 1_000_000,
  sendsPerDevice: 1_000_000,
  readsPerDevice: 1_000_000,
  managerActionsPerDevice: 1_000_000,
  setupsPerAddress: 1_000_000,
};

const summarySql = `
  SELECT business_date AS day, count(*) AS orders, CAST(sum(total_paisa) AS bigint) AS sales,
         CAST(sum((SELECT count(*) FROM order_lines l WHERE l.order_id = o.order_id)) AS bigint) AS lines,
         CAST(sum((SELECT coalesce(sum(p.amount_paisa), 0) FROM payments p WHERE p.order_id = o.order_id)) AS bigint)
           AS paid
  FROM orders o GROUP BY business_date ORDER BY business_date`;

export interface DayTotals {
  readonly day: string;
  readonly orders: number;
  readonly sales: number;
  readonly lines: number;
  readonly paid: number;
}

/** Orders, lines and money per business day, from the counter's own file. */
export function counterTotals(counter: Counter): DayTotals[] {
  return counter.rows(summarySql) as unknown as DayTotals[];
}

/** The same numbers from the cloud. */
export async function cloudTotals(cloud: TestDatabase): Promise<DayTotals[]> {
  const rows = await cloud.rows<Record<string, unknown>>(
    summarySql.replace('business_date AS day', 'business_date::text AS day'),
  );
  return rows.map((row) => ({
    day: String(row['day']),
    orders: Number(row['orders']),
    sales: Number(row['sales']),
    lines: Number(row['lines']),
    paid: Number(row['paid']),
  }));
}
