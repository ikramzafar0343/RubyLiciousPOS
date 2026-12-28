import { BrowserWindow, session } from 'electron';
import { isOwnPage, uiOrigin } from './uiFiles.ts';

/** Written out in full, even where Electron already does this (ELE-06). */
export const safeWebPreferences = {
  contextIsolation: true,
  sandbox: true,
  nodeIntegration: false,
  webSecurity: true,
  devTools: false,
  spellcheck: false,
} as const;

/** The screen may use nothing of this PC by itself: no camera, microphone, location or notifications. */
export function refuseAllPermissions(): void {
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, answer) => answer(false));
  session.defaultSession.setPermissionCheckHandler(() => false);
  session.defaultSession.setDevicePermissionHandler(() => false);
  // Otherwise Electron downloads word lists for a spelling check that the POS does not use.
  session.defaultSession.setSpellCheckerLanguages([]);
  session.defaultSession.setSpellCheckerEnabled(false);
}

export function openPosWindow(preload: string, reportCrash: (reason: string) => void): BrowserWindow {
  const window = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 640,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: '#17110D',
    title: 'Ruby Licious POS',
    webPreferences: { ...safeWebPreferences, preload },
  });
  const { webContents } = window;
  webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  webContents.on('will-navigate', (event) => {
    if (!isOwnPage(event.url)) event.preventDefault();
  });
  webContents.on('will-attach-webview', (event) => event.preventDefault());
  let crashes = 0;
  webContents.on('render-process-gone', (_event, { reason }) => {
    reportCrash(reason);
    if (reason === 'clean-exit') return;
    crashes += 1;
    // The cart is saved after each change, so nothing typed is lost (ELE-21).
    setTimeout(() => !window.isDestroyed() && webContents.reload(), Math.min(crashes * 500, 5_000));
  });
  window.once('ready-to-show', () => {
    window.maximize();
    window.show();
  });
  void window.loadURL(`${uiOrigin}/sale/`);
  return window;
}
