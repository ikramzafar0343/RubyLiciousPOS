import { businessDate, daysBefore } from '@ruby/business-rules';
import {
  countOpenOrders,
  countWaiting,
  findOpenShift,
  read,
  readActiveStaff,
  readOrdersInReview,
  readSync,
  removeOldData,
  write,
  type PhoneDevice,
  type Staff,
} from '@ruby/mobile-database';
import { startSyncLoop, syncOnce, type SyncLoop, type SyncResult } from '@ruby/sync';
import type { PhonePhase, PhoneStatus } from '../bridge/index.ts';
import type { PhoneCloud } from '../cloud/phoneCloud.ts';
import { StaffSession } from '../features/staff/staffSession.ts';
import { keptDays, phoneSyncStore } from '../sync/phoneSyncStore.ts';

export interface PhoneParts {
  readonly now?: () => Date;
  readonly onStatus?: (status: PhoneStatus) => void;
  /** Asks the browser how safe and how full its storage is. */
  readonly readStorage?: () => Promise<PhoneStatus['storage']>;
}

const pauseWhenUpToDateMs = 30_000;
const keptEntryDays = 30;
const dayMs = 24 * 60 * 60_000;

/** Everything that runs behind the screens of one phone: its data, who is signed in, and sync. */
export class PhoneApp {
  readonly database: IDBDatabase;
  readonly cloud: PhoneCloud;
  readonly session: StaffSession;
  readonly now: () => Date;
  readonly closing = new AbortController();
  private readonly onStatus: (status: PhoneStatus) => void;
  private readonly readStorage: () => Promise<PhoneStatus['storage']>;
  private storage: PhoneStatus['storage'] = { isProtected: true, freeMegabytes: null };
  private loop: SyncLoop | null = null;
  private last: SyncResult | null = null;
  private isLoginRenewed = false;
  private lastStatus = '';

  constructor(database: IDBDatabase, cloud: PhoneCloud, parts: PhoneParts = {}) {
    this.database = database;
    this.cloud = cloud;
    this.now = parts.now ?? (() => new Date());
    this.onStatus = parts.onStatus ?? (() => undefined);
    this.readStorage = parts.readStorage ?? (() => Promise.resolve(this.storage));
    this.session = new StaffSession(database, this.now);
  }

  /** Starts sync when this phone has been set up with a cloud. Selling never waits for it. */
  async connect(): Promise<void> {
    if (this.loop) return;
    const device = await read(this.database, (tables) => tables.setting('device'));
    if (!device || device.isAlone) return;
    const job = { store: phoneSyncStore(this.database, this.now), cloud: this.cloud };
    this.loop = startSyncLoop(async (round) => {
      // Stays when saving fails, for example because the storage is full. The loop then tries again.
      this.last = { kind: 'unknown', code: 'localFault', retryAfterSeconds: 0 };
      try {
        const login = await this.renewLogin(round.signal);
        this.last = login.kind === 'upToDate' ? await syncOnce({ ...job, ...round }) : login;
        return this.last;
      } finally {
        void this.tellStatus();
      }
    }, pauseWhenUpToDateMs);
  }

  /** Browsers keep a cookie for 400 days at most, so it is renewed whenever the app is opened. */
  private async renewLogin(signal: AbortSignal): Promise<SyncResult> {
    if (this.isLoginRenewed) return { kind: 'upToDate' };
    const answer = await this.cloud.logIn(false, signal);
    if (answer.kind === 'ok') {
      this.isLoginRenewed = true;
      return { kind: 'upToDate' };
    }
    const code = answer.kind === 'refused' ? answer.code : answer.reason;
    return { kind: answer.kind, code, retryAfterSeconds: answer.retryAfterSeconds };
  }

  /** True when the last sync worked. Another device's order may be edited only then (SYN-16). */
  isOnline(): boolean {
    return this.last?.kind === 'upToDate';
  }

  /** Call after saving something the cloud must have. */
  wakeSync(): void {
    this.loop?.wake();
  }

  /** The app is in front again, or the connection may be back (PWA-16). */
  retrySync(): void {
    this.loop?.retryNow();
  }

  /** Removes what a phone does not need any more, and looks at the storage. */
  async tidyUp(): Promise<void> {
    const device = await read(this.database, (tables) => tables.setting('device'));
    this.storage = await this.readStorage();
    if (!device) return;
    const oldestDate = daysBefore(businessDate(this.now(), device.dayEndMinutes), keptDays);
    const oldestTime = new Date(this.now().getTime() - keptEntryDays * dayMs).toISOString();
    await write(this.database, (tables) => removeOldData(tables, { oldestDate, oldestTime }));
  }

  /** Tells the screens what is true now, if anything is different. */
  async tellStatus(): Promise<void> {
    if (this.closing.signal.aborted) return;
    const status = await this.status();
    const text = JSON.stringify(status);
    if (text === this.lastStatus) return;
    this.lastStatus = text;
    this.onStatus(status);
  }

  async status(): Promise<PhoneStatus> {
    const staff = await this.session.staff();
    const facts = await read(this.database, async (tables) => {
      const shift = await findOpenShift(tables);
      return {
        device: await tables.setting('device'),
        people: await readActiveStaff(tables),
        shift,
        openedBy: shift && (await tables.get('staff', shift.openedBy)),
        openOrders: await countOpenOrders(tables),
        waiting: await countWaiting(tables),
        needsReview: (await readOrdersInReview(tables)).length,
        sync: await readSync(tables),
        columns: (await tables.setting('printColumns')) ?? 48,
        papersToCheck: await tables.count('prints', 'state', 'unknown'),
      };
    });
    const { device, people, shift, sync } = facts;
    return {
      phase: decidePhase(device, people.length > 0, sync.lastSuccessAt, staff, shift !== undefined),
      phoneName: device?.numberSeries ?? null,
      today: device ? businessDate(this.now(), device.dayEndMinutes) : null,
      staff,
      people: people.map(({ staffId, name, role, phonePin }) => ({ staffId, name, role, hasPin: phonePin !== null })),
      shift: shift
        ? { shiftId: shift.shiftId, openedAt: shift.openedAt, openedByName: facts.openedBy?.name ?? '' }
        : null,
      openOrders: facts.openOrders,
      sync: {
        connection: device?.isAlone
          ? 'none'
          : this.last === null
            ? 'connecting'
            : this.isOnline()
              ? 'online'
              : 'offline',
        problem: this.last && this.last.kind !== 'upToDate' ? this.last.code : null,
        waiting: facts.waiting,
        needsReview: facts.needsReview,
        feedPosition: sync.feedPosition,
        lastSuccessAt: sync.lastSuccessAt,
        clockDifferenceSeconds: sync.clockDifferenceSeconds,
      },
      printer: { columns: facts.columns, toCheck: facts.papersToCheck },
      storage: this.storage,
    };
  }

  /** Stops new work and the present request. */
  async close(): Promise<void> {
    this.closing.abort();
    await this.loop?.stop();
  }
}

function decidePhase(
  device: PhoneDevice | undefined,
  hasPeople: boolean,
  lastSyncAt: string | null,
  staff: Staff | null,
  hasShift: boolean,
): PhonePhase {
  if (!device) return 'setup';
  if (!hasPeople && device.isAlone) return 'firstManager';
  if (!hasPeople) return lastSyncAt === null ? 'firstSync' : 'noStaff';
  if (!staff) return 'locked';
  return hasShift ? 'ready' : 'startShift';
}
