import { join } from 'node:path';
import { app, dialog, Menu, protocol, type BrowserWindow } from 'electron';
import { openDatabase, readMenuPicture } from '@ruby/desktop-database';
import { CounterApp } from '../app/counterApp.ts';
import { connectScreen } from './connectScreen.ts';
import { createFaultLog } from './faultLog.ts';
import { openPosWindow, refuseAllPermissions } from './posWindow.ts';
import { answerUiRequest } from './uiFiles.ts';
import { windowsKeeper } from './windowsKeeper.ts';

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

  let database: ReturnType<typeof openDatabase>;
  try {
    database = openDatabase(join(dataFolder, 'pos.db'));
  } catch (error) {
    reportFault('openDatabase', error);
    dialog.showErrorBox(
      'The saved orders could not be opened',
      `Nothing was deleted. Please ask for help and do not remove this folder:\n${dataFolder}`,
    );
    app.exit(1);
    return;
  }
  const counter = new CounterApp(database, windowsKeeper);
  const files = {
    folder: join(import.meta.dirname, 'ui'),
    readPicture: (pictureId: string) => readMenuPicture(database, pictureId),
  };
  protocol.handle('app', (request) => answerUiRequest(files, request.url));

  window = openPosWindow(join(import.meta.dirname, 'preload.cjs'), (reason) => reportFault(`screen: ${reason}`, null));
  const disconnect = connectScreen(counter, window, reportFault);
  counter.connect().catch((error: unknown) => reportFault('connect', error));

  let isClosed = false;
  app.on('window-all-closed', () => app.quit());
  app.on('before-quit', (event) => {
    if (isClosed) return;
    event.preventDefault();
    disconnect();
    void counter
      .close()
      .catch((error: unknown) => reportFault('close', error))
      .finally(() => {
        database.close();
        isClosed = true;
        app.quit();
      });
  });
}
