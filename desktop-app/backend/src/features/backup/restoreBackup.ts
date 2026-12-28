import { randomInt } from 'node:crypto';
import { constants, copyFileSync, existsSync, mkdirSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { createUuidV7, RuleError } from '@ruby/business-rules';
import {
  checkDatabaseFile,
  DatabaseError,
  forgetUnfinishedWork,
  inTransaction,
  openDatabase,
  readBackupFacts,
  readDevice,
  readStaffLogins,
  readUsedSeries,
  replaceIdentity,
  type BackupFacts,
  type SqliteDatabase,
  type Staff,
} from '@ruby/desktop-database';
import { logActivity } from '../staff/approval.ts';
import { StaffSession, type SignInResult } from '../staff/staffSession.ts';

export interface BackupPreview extends BackupFacts {
  /** One of these people must enter a PIN before the backup is put back (OPS-04). */
  readonly managers: readonly Staff[];
}

const databaseName = 'pos.db';
const readyName = 'restore-ready.db';
const helperEndings = ['', '-wal', '-shm', '-journal'] as const;

/**
 * Prepares a backup in a separate file. The live database is not touched before the backup was opened,
 * checked, updated to this app version and approved by a manager.
 */
export class RestoreAttempt {
  readonly preview: BackupPreview;
  private readonly folder: string;
  private readonly path: string;
  private readonly database: ReturnType<typeof openDatabase>;
  private readonly session: StaffSession;
  private readonly now: () => Date;

  constructor(folder: string, backupPath: string, now: () => Date = () => new Date()) {
    this.folder = folder;
    this.now = now;
    this.path = join(folder, 'restore-check.db');
    removeWithHelpers(this.path);
    this.database = openCopy(backupPath, this.path);
    this.session = new StaffSession(this.database, now);
    const facts = readBackupFacts(this.database);
    const managers = readStaffLogins(this.database)
      .filter(({ role }) => role === 'manager')
      .map(({ staffId, name, role }) => ({ staffId, name, role }));
    if (!facts || managers.length === 0) {
      this.cancel();
      throw new RuleError('backupEmpty', 'This backup was made before the PC was set up. Choose a newer one');
    }
    this.preview = { ...facts, managers };
  }

  /** After the right PIN the backup has a new identity and waits in the folder for `finishRestore`. */
  async approve(managerId: string, pin: string): Promise<SignInResult> {
    if (!this.preview.managers.some(({ staffId }) => staffId === managerId)) {
      throw new RuleError('managerNeeded', 'A manager must approve this');
    }
    const answer = await this.session.signIn(managerId, pin);
    if (answer.kind !== 'signedIn') return answer;
    startNewIdentity(this.database, answer.staff, this.now());
    // One plain file, so that nothing is left behind in a helper file when it is moved.
    this.database.pragma('journal_mode = DELETE');
    this.database.close();
    renameSync(this.path, join(this.folder, readyName));
    return answer;
  }

  cancel(): void {
    this.database.close();
    removeWithHelpers(this.path);
  }
}

function openCopy(backupPath: string, path: string): ReturnType<typeof openDatabase> {
  try {
    copyFileSync(backupPath, path, constants.COPYFILE_EXCL);
    checkDatabaseFile(path);
    return openDatabase(path);
  } catch (error) {
    removeWithHelpers(path);
    if (error instanceof DatabaseError && error.code === 'databaseNewerThanApp') {
      throw new RuleError('backupNewer', 'This backup was made by a newer version of the app. Update the app first');
    }
    throw new RuleError('backupUnreadable', 'This file cannot be used as a backup. Choose another one');
  }
}

/** Old order and sync numbers could repeat, so the PC goes on as a new device (SQL-28, SYN-21). */
export function startNewIdentity(database: SqliteDatabase, manager: Staff, now: Date): void {
  inTransaction(database, () => {
    const { numberSeries: before } = readDevice(database);
    const next = {
      deviceId: createUuidV7(now),
      numberSeries: chooseSeries(readUsedSeries(database)),
      replacedAt: now.toISOString(),
    };
    replaceIdentity(database, next);
    forgetUnfinishedWork(database);
    logActivity(database, manager, 'backupRestored', next.deviceId, `${before} is now ${next.numberSeries}`, now);
  });
}

/** D and M are given by the cloud. I, L and O look like numbers on a receipt. */
const seriesLetters = 'ABCEFGHJKNPQRSTUVWXYZ';

/** Chosen by this PC, because it must also work without internet. The cloud refuses one that is in use. */
export function chooseSeries(used: readonly string[]): string {
  for (;;) {
    const series = `${seriesLetters[randomInt(seriesLetters.length)] ?? 'A'}${randomInt(1, 100)}`;
    if (!used.includes(series)) return series;
  }
}

/**
 * Puts an approved backup in the place of the live database. Also called at every start, because the power
 * can go off between the steps. The old database is kept in its own folder and never deleted (SQL-25).
 */
export function finishRestore(folder: string, now: Date): boolean {
  const ready = join(folder, readyName);
  if (!existsSync(ready)) return false;
  const live = join(folder, databaseName);
  const keptFolder = join(folder, 'replaced', now.toISOString().replaceAll(/[-:.]/g, ''));
  for (const ending of helperEndings) {
    if (!existsSync(live + ending)) continue;
    mkdirSync(keptFolder, { recursive: true });
    renameSync(live + ending, join(keptFolder, databaseName + ending));
  }
  renameSync(ready, live);
  return true;
}

export function removeWithHelpers(path: string): void {
  for (const ending of helperEndings) rmSync(path + ending, { force: true });
}
