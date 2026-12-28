export type BackupReason = 'daily' | 'shift' | 'update' | 'manual';

export interface BackupFile {
  readonly name: string;
  readonly madeAt: Date;
}

const dailyCopies = 14;
const weeklyCopies = 8;
const pattern = /^pos-(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z-(daily|shift|update|manual)\.db$/;

/** The time is in the name, because copying a file to another disk can change its date. */
export function backupName(madeAt: Date, reason: BackupReason): string {
  return `pos-${madeAt.toISOString().replaceAll(/[-:]|\.\d{3}/g, '')}-${reason}.db`;
}

/** Our own backups in a folder listing, the newest first. Any other file is not ours and is left alone. */
export function readBackupNames(names: readonly string[]): BackupFile[] {
  return names
    .flatMap((name) => {
      const parts = pattern.exec(name);
      if (!parts) return [];
      const [year, month, day, hour, minute, second] = parts.slice(1, 7).map(Number) as [
        number,
        number,
        number,
        number,
        number,
        number,
      ];
      return [{ name, madeAt: new Date(Date.UTC(year, month - 1, day, hour, minute, second)) }];
    })
    .sort((one, other) => other.madeAt.getTime() - one.madeAt.getTime());
}

/**
 * The backups that are not needed any more. The newest of each of the last 14 days and the last 8 weeks stay
 * (SQL-26). Days without a backup are not counted, so a closed shop does not lose its old ones.
 */
export function findOldBackups(names: readonly string[]): string[] {
  const files = readBackupNames(names);
  const keep = new Set([
    ...newestOfEach(files, localDay, dailyCopies),
    ...newestOfEach(files, (date) => localDay(mondayOf(date)), weeklyCopies),
  ]);
  return files.filter(({ name }) => !keep.has(name)).map(({ name }) => name);
}

function newestOfEach(files: readonly BackupFile[], periodOf: (date: Date) => string, periods: number): string[] {
  const newest = new Map<string, string>();
  for (const { name, madeAt } of files) {
    const period = periodOf(madeAt);
    if (!newest.has(period)) newest.set(period, name);
  }
  return [...newest.values()].slice(0, periods);
}

export function localDay(date: Date): string {
  const two = (value: number): string => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

function mondayOf(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() - ((date.getDay() + 6) % 7), 12);
}
