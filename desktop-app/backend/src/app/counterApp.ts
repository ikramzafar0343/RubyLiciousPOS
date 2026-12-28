import { businessDate, RuleError } from '@ruby/business-rules';
import {
  countOpenOrders,
  countWaitingPrintJobs,
  findOpenShift,
  isDeviceSetUp,
  isRegistered,
  readCloudAddress,
  readDevice,
  readStaffLogins,
  readSyncStatus,
  type SqliteDatabase,
} from '@ruby/desktop-database';
import type { CounterPhase, CounterStatus } from '../bridge/results.ts';
import type { CloudClient } from '../cloud/cloudClient.ts';
import type { Backups } from '../features/backup/backups.ts';
import type { RestoreDesk } from '../features/backup/restoreDesk.ts';
import { registerRestored, registerWithCode } from '../features/setup/registerRestored.ts';
import { connectToCloud } from '../features/setup/setUpCounter.ts';
import type { PreparedStaffChange } from '../features/staff/staffChanges.ts';
import { StaffSession } from '../features/staff/staffSession.ts';
import type { SecretKeeper } from '../security/secretKeeper.ts';
import type { SyncResult } from '../sync/syncOnce.ts';
import { startSyncWorker, type SyncWorker } from '../sync/syncWorker.ts';

/** What the shell gives to the app. Tests leave out what they do not use. */
export interface CounterParts {
  readonly now?: () => Date;
  readonly backups?: Backups;
  /** Puts a backup back. Only for a PC that is new or whose saved data cannot be read. */
  readonly restore?: RestoreDesk;
  /** The live database could not be read. Only putting a backup back is possible. */
  readonly isDamaged?: boolean;
  /** Lets the person choose a folder in a Windows dialog. Null when it was closed. */
  readonly chooseFolder?: () => Promise<string | null>;
}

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

  readonly backups: Backups | null;
  readonly restore: RestoreDesk | null;
  readonly chooseFolder: () => Promise<string | null>;
  private readonly isDamaged: boolean;

  constructor(database: SqliteDatabase, keeper: SecretKeeper, parts: CounterParts = {}) {
    this.database = database;
    this.keeper = keeper;
    this.now = parts.now ?? (() => new Date());
    this.backups = parts.backups ?? null;
    this.restore = parts.restore ?? null;
    this.chooseFolder = parts.chooseFolder ?? (() => Promise.resolve(null));
    this.isDamaged = parts.isDamaged ?? false;
    this.session = new StaffSession(database, this.now);
  }

  /** Starts sync when this PC has been set up. Selling never waits for it. */
  async connect(): Promise<void> {
    const address = readCloudAddress(this.database);
    if (this.worker || address === null || !isDeviceSetUp(this.database)) return;
    const cloud = await connectToCloud(this.database, this.keeper, address);
    if (this.closing.signal.aborted) return;
    this.cloud = cloud;
    this.worker = startSyncWorker(this.database, cloud, (signal) =>
      isRegistered(this.database)
        ? Promise.resolve({ kind: 'upToDate' })
        : registerRestored(this.database, this.keeper, address, signal),
    );
  }

  /** Lets the new ID of a restored PC use a setup code when its old login cannot be read any more. */
  async registerWithCode(code: string): Promise<SyncResult> {
    const address = readCloudAddress(this.database);
    if (address === null || !isDeviceSetUp(this.database))
      throw new RuleError('deviceNotSetUp', 'Set up this PC first');
    if (isRegistered(this.database)) return { kind: 'upToDate' };
    const answer = await registerWithCode(this.database, this.keeper, address, code, this.closing.signal);
    if (answer.kind === 'upToDate') {
      // A new worker starts at once instead of waiting for the end of the present pause.
      await this.worker?.stop();
      this.worker = null;
      await this.connect();
    }
    return answer;
  }

  /** The cloud, or null when this PC is not connected to one yet. */
  cloudClient(): CloudClient | null {
    return this.cloud;
  }

  /** An empty PC has nothing to keep. */
  async backUpToday(): Promise<void> {
    if (isDeviceSetUp(this.database)) await this.backups?.makeIfNoneToday();
  }

  /** True when the last sync worked. Another counter's order may be edited only then (SYN-16). */
  isOnline(): boolean {
    return connectionOf(this.worker?.lastResult() ?? null) === 'online';
  }

  /** Call after saving something the cloud must have. */
  wakeSync(): void {
    this.worker?.wake();
  }

  /** Stops new work and the present request. It never waits for the internet (ELE-20). */
  async close(): Promise<void> {
    this.closing.abort();
    this.restore?.cancel();
    await Promise.all([this.worker?.stop(), this.backups?.stop()]);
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
      phase: this.isDamaged
        ? 'damaged'
        : decidePhase(device !== null, people.length > 0, sync.lastSuccessAt, staff !== null, shift !== null),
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
        feedPosition: sync.feedPosition,
        lastSuccessAt: sync.lastSuccessAt,
        clockDifferenceSeconds: sync.clockDifferenceSeconds,
      },
      waitingToPrint: countWaitingPrintJobs(database),
      backup: this.backups?.status() ?? null,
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
