import { join } from 'node:path';
import { RuleError } from '@ruby/business-rules';
import type { SignInResult } from '../staff/staffSession.ts';
import type { BackupFile } from './backupFiles.ts';
import { listBackups } from './backups.ts';
import { RestoreAttempt, type BackupPreview } from './restoreBackup.ts';

export interface RestorePlace {
  readonly folder: string;
  readonly backupFolder: string;
  /** Lets the person choose a file in a Windows dialog. Null when the dialog was closed. */
  readonly chooseFile: () => Promise<string | null>;
  /** Called after the approved backup is ready. The shell then puts it in place and opens it. */
  readonly onApproved: () => void;
}

/** Choosing, checking and approving one backup at a time. */
export class RestoreDesk {
  private readonly place: RestorePlace;
  private attempt: RestoreAttempt | null = null;
  private isApproving = false;

  constructor(place: RestorePlace) {
    this.place = place;
  }

  list(): BackupFile[] {
    return listBackups(this.place.backupFolder);
  }

  async open(name: string | null): Promise<BackupPreview | null> {
    const path = name === null ? await this.place.chooseFile() : this.pathOf(name);
    if (path === null) return null;
    if (this.isApproving) throw new RuleError('restoreRunning', 'The backup is already being put back');
    this.cancel();
    this.attempt = new RestoreAttempt(this.place.folder, path);
    return this.attempt.preview;
  }

  async approve(managerId: string, pin: string): Promise<SignInResult> {
    if (!this.attempt || this.isApproving) throw new RuleError('backupNotOpen', 'Choose a backup first');
    this.isApproving = true;
    try {
      const answer = await this.attempt.approve(managerId, pin);
      if (answer.kind === 'signedIn') {
        this.attempt = null;
        this.place.onApproved();
      }
      return answer;
    } finally {
      this.isApproving = false;
    }
  }

  cancel(): void {
    if (this.isApproving) return;
    this.attempt?.cancel();
    this.attempt = null;
  }

  /** Only a name from the list, so the screen cannot point to any other file. */
  private pathOf(name: string): string {
    if (!this.list().some((file) => file.name === name)) {
      throw new RuleError('backupNotFound', 'This backup is not there any more');
    }
    return join(this.place.backupFolder, name);
  }
}
