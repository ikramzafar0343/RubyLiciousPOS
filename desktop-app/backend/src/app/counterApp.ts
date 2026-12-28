import { businessDate } from '@ruby/business-rules';
import {
  countOpenOrders,
  countOrderChanges,
  countWaitingPrintJobs,
  findOpenShift,
  isDeviceSetUp,
  readCloudAddress,
  readDevice,
  readStaffLogins,
  readSyncStatus,
  type SqliteDatabase,
} from '@ruby/desktop-database';
import type { CounterPhase, CounterStatus } from '../bridge/results.ts';
import type { CloudClient } from '../cloud/cloudClient.ts';
import { connectToCloud } from '../features/setup/setUpCounter.ts';
import type { PreparedStaffChange } from '../features/staff/staffChanges.ts';
import { StaffSession } from '../features/staff/staffSession.ts';
import type { SecretKeeper } from '../security/secretKeeper.ts';
import type { SyncResult } from '../sync/syncOnce.ts';
import { startSyncWorker, type SyncWorker } from '../sync/syncWorker.ts';

/** One running counter: its database, who is signed in, and its connection to the cloud. */
export class CounterApp {
  readonly session: StaffSession;
  /** A staff change whose answer got lost. The same one is sent again when the person tries again. */
  unansweredStaffChange: { readonly form: string; readonly change: PreparedStaffChange } | null = null;
  readonly closing = new AbortController();
  private cloud: CloudClient | null = null;
  private worker: SyncWorker | null = null;

  readonly database: SqliteDatabase;
  readonly keeper: SecretKeeper;
  readonly now: () => Date;

  constructor(database: SqliteDatabase, keeper: SecretKeeper, now: () => Date = () => new Date()) {
    this.database = database;
    this.keeper = keeper;
    this.now = now;
    this.session = new StaffSession(database, now);
  }

  /** Starts sync when this PC has been set up. Selling never waits for it. */
  async connect(): Promise<void> {
    const address = readCloudAddress(this.database);
    if (this.worker || address === null || !isDeviceSetUp(this.database)) return;
    const cloud = await connectToCloud(this.database, this.keeper, address);
    if (this.closing.signal.aborted) return;
    this.cloud = cloud;
    this.worker = startSyncWorker(this.database, cloud);
  }

  /** The cloud, or null when this PC is not connected to one yet. */
  cloudClient(): CloudClient | null {
    return this.cloud;
  }

  /** Call after saving something the cloud must have. */
  wakeSync(): void {
    this.worker?.wake();
  }

  /** Stops new work and the present request. It never waits for the internet (ELE-20). */
  async close(): Promise<void> {
    this.closing.abort();
    await this.worker?.stop();
  }

  status(): CounterStatus {
    const { database, session } = this;
    const people = readStaffLogins(database).map(({ staffId, name, role }) => ({ staffId, name, role }));
    const shift = findOpenShift(database) ?? null;
    const staff = session.staff();
    const sync = readSyncStatus(database);
    const last = this.worker?.lastResult() ?? null;
    const device = isDeviceSetUp(database) ? readDevice(database) : null;
    return {
      phase: decidePhase(device !== null, people.length > 0, sync.lastSuccessAt, staff !== null, shift !== null),
      restaurantName: device?.restaurantName ?? null,
      counterName: device?.numberSeries ?? null,
      today: device && businessDate(this.now(), device.dayEndMinutes),
      staff,
      people,
      shift,
      openOrders: countOpenOrders(database),
      sync: {
        connection: connectionOf(last),
        problem: last && last.kind !== 'upToDate' ? last.code : null,
        waiting: sync.waiting,
        needsReview: sync.needsReview,
        onlyHere: countOrderChanges(database),
        lastSuccessAt: sync.lastSuccessAt,
        clockDifferenceSeconds: sync.clockDifferenceSeconds,
      },
      waitingToPrint: countWaitingPrintJobs(database),
    };
  }
}

function connectionOf(last: SyncResult | null): CounterStatus['sync']['connection'] {
  if (last === null) return 'connecting';
  return last.kind === 'upToDate' ? 'online' : 'offline';
}

/** The first manager may be added only after the staff list of the restaurant was asked for once. */
function decidePhase(
  isSetUp: boolean,
  hasPeople: boolean,
  lastSyncAt: string | null,
  isSignedIn: boolean,
  hasShift: boolean,
): CounterPhase {
  if (!isSetUp) return 'setup';
  if (!hasPeople) return lastSyncAt === null ? 'firstSync' : 'firstManager';
  if (!isSignedIn) return 'locked';
  return hasShift ? 'ready' : 'startShift';
}
