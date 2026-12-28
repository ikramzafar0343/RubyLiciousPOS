import { createHash } from 'node:crypto';
import { closeSync, copyFileSync, existsSync, fsyncSync, mkdirSync, openSync } from 'node:fs';
import { readdirSync, readFileSync, renameSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { checkDatabaseFile, copyDatabase } from '@ruby/desktop-database';
import { backupName, findOldBackups, type BackupReason } from './backupFiles.ts';

export interface BackupJob {
  readonly databasePath: string;
  readonly folder: string;
  /** A folder on another disk, or null. */
  readonly secondFolder: string | null;
  readonly reason: BackupReason;
  readonly madeAt: string;
}

/** `sameDisk` means the copy is there, but both copies are lost if this one disk breaks. */
export type SecondCopy = 'saved' | 'sameDisk' | 'failed' | 'notSet';

export interface BackupResult {
  readonly path: string;
  readonly secondCopy: SecondCopy;
}

/** Runs in its own thread (ELE-05). A backup gets its real name only after it was opened and checked (SQL-27). */
export async function makeBackup(job: BackupJob): Promise<BackupResult> {
  mkdirSync(job.folder, { recursive: true });
  const name = backupName(new Date(job.madeAt), job.reason);
  const path = join(job.folder, name);
  await finishFile(path, async (partial) => {
    await copyDatabase(job.databasePath, partial);
    checkDatabaseFile(partial);
  });
  const secondCopy = job.secondFolder === null ? 'notSet' : await makeSecondCopy(path, name, job.secondFolder);
  removeOld(job.folder);
  if (job.secondFolder !== null && secondCopy !== 'failed') removeOld(job.secondFolder);
  return { path, secondCopy };
}

async function makeSecondCopy(path: string, name: string, folder: string): Promise<SecondCopy> {
  try {
    // A disk that is not plugged in must not become a new folder on this disk.
    if (!existsSync(folder)) return 'failed';
    await finishFile(join(folder, name), (partial) => {
      copyFileSync(path, partial);
      if (checksumOf(partial) !== checksumOf(path)) throw new Error('The second copy is different');
    });
    return statSync(folder).dev === statSync(path).dev ? 'sameDisk' : 'saved';
  } catch {
    return 'failed';
  }
}

/** Writes under another name first, so a power cut never leaves half a backup that looks like a whole one. */
async function finishFile(path: string, write: (partial: string) => Promise<void> | void): Promise<void> {
  const partial = `${path}.partial`;
  rmSync(partial, { force: true });
  try {
    await write(partial);
    // Windows can only save a file to the disk through a handle that may write.
    const file = openSync(partial, 'r+');
    try {
      fsyncSync(file);
    } finally {
      closeSync(file);
    }
    renameSync(partial, path);
  } catch (error) {
    rmSync(partial, { force: true });
    throw error;
  }
}

function removeOld(folder: string): void {
  const names = readdirSync(folder);
  const unfinished = names.filter((name) => /^pos-\d{8}T\d{6}Z-[a-z]+\.db\.partial(-journal)?$/.test(name));
  for (const name of [...findOldBackups(names), ...unfinished]) rmSync(join(folder, name), { force: true });
}

const checksumOf = (path: string): string => createHash('sha256').update(readFileSync(path)).digest('hex');
