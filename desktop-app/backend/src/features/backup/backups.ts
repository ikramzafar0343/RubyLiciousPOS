import { existsSync, readdirSync } from 'node:fs';
import { localDay, readBackupNames, type BackupFile, type BackupReason } from './backupFiles.ts';
import type { SecondCopy } from './makeBackup.ts';
import { runBackup } from './runBackup.ts';

export interface BackupStatus {
  readonly lastAt: string | null;
  readonly isRunning: boolean;
  /** Why the last try failed, or null. */
  readonly problem: string | null;
  /** The folder for the second copy, or null when none was chosen. */
  readonly secondFolder: string | null;
  /** Null until a backup was made since the app started. */
  readonly secondCopy: SecondCopy | null;
}

export interface BackupPlace {
  readonly databasePath: string;
  readonly folder: string;
  readonly readSecondFolder: () => string | null;
  readonly now?: () => Date;
}

/** Makes backups of one database, one at a time, and knows how the last one went. */
export class Backups {
  private readonly place: BackupPlace;
  private readonly stopping = new AbortController();
  private running: Promise<void> | null = null;
  private problem: string | null = null;
  private secondCopy: SecondCopy | null = null;
  private lastAt: Date | null;

  constructor(place: BackupPlace) {
    this.place = place;
    this.lastAt = this.list()[0]?.madeAt ?? null;
  }

  list(): BackupFile[] {
    return listBackups(this.place.folder);
  }

  status(): BackupStatus {
    return {
      lastAt: this.lastAt?.toISOString() ?? null,
      isRunning: this.running !== null,
      problem: this.problem,
      secondFolder: this.place.readSecondFolder(),
      secondCopy: this.secondCopy,
    };
  }

  /** Never throws. A failed backup is shown on the screen and must not stop a sale or a shift. */
  async make(reason: BackupReason): Promise<void> {
    while (this.running) await this.running;
    if (this.stopping.signal.aborted) return;
    this.running = this.makeOne(reason).finally(() => (this.running = null));
    await this.running;
  }

  async makeIfNoneToday(): Promise<void> {
    if (this.lastAt && localDay(this.lastAt) === localDay(this.time())) return;
    await this.make('daily');
  }

  async stop(): Promise<void> {
    this.stopping.abort();
    await this.running;
  }

  private async makeOne(reason: BackupReason): Promise<void> {
    const { databasePath, folder, readSecondFolder } = this.place;
    const madeAt = this.time();
    try {
      const job = { databasePath, folder, secondFolder: readSecondFolder(), reason, madeAt: madeAt.toISOString() };
      const { secondCopy } = await runBackup(job, this.stopping.signal);
      this.secondCopy = secondCopy;
      this.problem = null;
      this.lastAt = madeAt;
    } catch (error) {
      this.problem = error instanceof Error && 'code' in error ? String(error.code) : 'backupFailed';
    }
  }

  private time(): Date {
    return this.place.now?.() ?? new Date();
  }
}

export function listBackups(folder: string): BackupFile[] {
  return existsSync(folder) ? readBackupNames(readdirSync(folder)) : [];
}
