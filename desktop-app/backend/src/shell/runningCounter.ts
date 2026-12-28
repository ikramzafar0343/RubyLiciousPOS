import { join } from 'node:path';
import { dialog, type BrowserWindow, type OpenDialogOptions } from 'electron';
import { isDamaged, openDatabase, readBackupFolder, readMenuPicture } from '@ruby/desktop-database';
import { CounterApp } from '../app/counterApp.ts';
import { Backups } from '../features/backup/backups.ts';
import { openSafely } from '../features/backup/openSafely.ts';
import { removeWithHelpers } from '../features/backup/restoreBackup.ts';
import { RestoreDesk } from '../features/backup/restoreDesk.ts';
import { connectScreen } from './connectScreen.ts';
import { printingParts } from './printing.ts';
import { showShiftSign } from './shiftSign.ts';
import { windowsKeeper } from './windowsKeeper.ts';

const backupCheckEveryMs = 30 * 60_000;

export interface CounterPlace {
  readonly dataFolder: string;
  readonly reportFault: (place: string, error: unknown) => void;
  readonly window: () => BrowserWindow | null;
  /** Called when an approved backup waits to be put in place. */
  readonly onRestored: () => void;
}

export interface RunningCounter {
  readonly connect: (window: BrowserWindow) => void;
  readonly readPicture: (pictureId: string) => Uint8Array | undefined;
  readonly close: () => Promise<void>;
}

/** Opens the saved data and everything that works with it. It can be closed and started again after a restore. */
export async function startCounter({
  dataFolder,
  reportFault,
  window,
  onRestored,
}: CounterPlace): Promise<RunningCounter> {
  const { database, isBroken } = await openData(dataFolder, reportFault);
  const chooseOne = async (options: OpenDialogOptions): Promise<string | null> => {
    const parent = window();
    const answer = await (parent ? dialog.showOpenDialog(parent, options) : dialog.showOpenDialog(options));
    return answer.filePaths[0] ?? null;
  };
  const backupFolder = join(dataFolder, 'backups');
  const backups = new Backups({
    databasePath: join(dataFolder, 'pos.db'),
    folder: backupFolder,
    readSecondFolder: () => readBackupFolder(database),
  });
  const restore = new RestoreDesk({
    folder: dataFolder,
    backupFolder,
    chooseFile: () =>
      chooseOne({
        title: 'Choose a backup',
        properties: ['openFile'],
        filters: [{ name: 'POS backup', extensions: ['db'] }],
      }),
    // The answer must reach the screen before its channel is closed.
    onApproved: () => setTimeout(onRestored, 300),
  });
  const counter = new CounterApp(database, windowsKeeper, {
    restore,
    chooseFolder: () =>
      chooseOne({ title: 'Choose a folder on another disk', properties: ['openDirectory', 'createDirectory'] }),
    printing: printingParts(window, reportFault),
    onShift: (isOpen) => showShiftSign(isOpen, reportFault),
    ...(isBroken ? { isDamaged: true } : { backups }),
  });
  let disconnect: (() => void) | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;
  return {
    connect: (screen) => {
      disconnect = connectScreen(counter, screen, reportFault);
      counter.tellShift();
      if (isBroken) return;
      counter.connect().catch((error: unknown) => reportFault('connect', error));
      counter.startPrinting();
      void counter.backUpToday();
      timer = setInterval(() => void counter.backUpToday(), backupCheckEveryMs);
    },
    readPicture: (pictureId) => readMenuPicture(database, pictureId),
    close: async () => {
      if (timer) clearInterval(timer);
      disconnect?.();
      await counter.close().catch((error: unknown) => reportFault('close', error));
      database.close();
    },
  };
}

/** A damaged database is kept as it is. The app then runs on an empty one that can only put a backup back. */
async function openData(
  folder: string,
  reportFault: CounterPlace['reportFault'],
): Promise<{ database: ReturnType<typeof openDatabase>; isBroken: boolean }> {
  try {
    return { database: await openSafely(folder, new Date()), isBroken: false };
  } catch (error) {
    if (!isDamaged(error)) throw error;
    reportFault('databaseDamaged', error);
    const empty = join(folder, 'waiting-for-backup.db');
    removeWithHelpers(empty);
    return { database: openDatabase(empty), isBroken: true };
  }
}
