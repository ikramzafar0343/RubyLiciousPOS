import { copyFileSync, existsSync, mkdirSync, renameSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { needsMigration, openDatabase } from '@ruby/desktop-database';
import { finishRestore, removeWithHelpers } from './restoreBackup.ts';
import { runBackup } from './runBackup.ts';

/**
 * Opens the live database at the start of the app. Before an app update changes its tables, a checked backup
 * is made. If the change fails, that backup is put back, so the previous app version still works (ELE-25).
 */
export async function openSafely(folder: string, now: Date): Promise<ReturnType<typeof openDatabase>> {
  finishRestore(folder, now);
  const path = join(folder, 'pos.db');
  if (!existsSync(path) || statSync(path).size === 0 || !needsMigration(path)) return openDatabase(path);
  const backup = await runBackup({
    databasePath: path,
    folder: join(folder, 'backups'),
    secondFolder: null,
    reason: 'update',
    madeAt: now.toISOString(),
  });
  try {
    return openDatabase(path);
  } catch (error) {
    putBack(folder, path, backup.path, now);
    throw error;
  }
}

function putBack(folder: string, path: string, backupPath: string, now: Date): void {
  const kept = join(folder, 'replaced', `${now.toISOString().replaceAll(/[-:.]/g, '')}-update`);
  mkdirSync(kept, { recursive: true });
  const copy = `${path}.before-update`;
  removeWithHelpers(copy);
  copyFileSync(backupPath, copy);
  for (const ending of ['', '-wal', '-shm']) {
    if (existsSync(path + ending)) renameSync(path + ending, join(kept, `pos.db${ending}`));
  }
  renameSync(copy, path);
}
