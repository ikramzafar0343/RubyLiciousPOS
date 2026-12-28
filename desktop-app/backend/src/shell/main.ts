import { app, dialog, Menu, protocol, type BrowserWindow } from 'electron';
import { join } from 'node:path';
import { createFaultLog } from './faultLog.ts';
import { openPosWindow, refuseAllPermissions } from './posWindow.ts';
import { startCounter, type RunningCounter } from './runningCounter.ts';
import { answerUiRequest } from './uiFiles.ts';

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

// A second start only brings the first window to the front (ELE-04).
if (app.requestSingleInstanceLock()) {
  void start();
} else {
  app.quit();
}

async function start(): Promise<void> {
  const dataFolder = app.getPath('userData');
  const reportFault = createFaultLog(dataFolder);
  let window: BrowserWindow | null = null;
  app.on('second-instance', () => {
    if (window?.isMinimized()) window.restore();
    window?.focus();
  });
  process.on('uncaughtException', (error) => {
    reportFault('main', error);
    // Saved work is safe in the database. A clean new start is better than a half-working app (ELE-21).
    app.relaunch();
    app.exit(1);
  });
  await app.whenReady();
  Menu.setApplicationMenu(null);
  refuseAllPermissions();

  let running: RunningCounter | null = null;
  const openCounter = async (): Promise<RunningCounter | null> => {
    try {
      return await startCounter({ dataFolder, reportFault, window: () => window, onRestored: () => void swap() });
    } catch (error) {
      reportFault('openDatabase', error);
      dialog.showErrorBox(
        'The saved orders could not be opened',
        `Nothing was deleted. Please ask for help and do not remove this folder:\n${dataFolder}`,
      );
      app.exit(1);
      return null;
    }
  };
  /** An approved backup is ready. The old data is closed first, then the app goes on with the backup. */
  const swap = async (): Promise<void> => {
    const old = running;
    running = null;
    await old?.close();
    running = await openCounter();
    if (!window || !running) return;
    running.connect(window);
    window.webContents.reload();
  };

  running = await openCounter();
  if (!running) return;
  const files = {
    folder: join(import.meta.dirname, 'ui'),
    readPicture: (pictureId: string) => running?.readPicture(pictureId),
  };
  protocol.handle('app', (request) => answerUiRequest(files, request.url));
  window = openPosWindow(join(import.meta.dirname, 'preload.cjs'), (reason) => reportFault(`screen: ${reason}`, null));
  running.connect(window);

  let isClosed = false;
  app.on('window-all-closed', () => app.quit());
  app.on('before-quit', (event) => {
    if (isClosed) return;
    event.preventDefault();
    void Promise.resolve(running?.close()).finally(() => {
      isClosed = true;
      app.quit();
    });
  });
}
