import { ipcMain, type BrowserWindow, type IpcMainInvokeEvent } from 'electron';
import type { ActionAnswer } from '../bridge/index.ts';
import { actionNames } from '../bridge/actionNames.ts';
import type { ActionName } from '../bridge/schemas.ts';
import type { CounterApp } from '../app/counterApp.ts';
import { runAction } from '../app/runAction.ts';
import { isOwnPage } from './uiFiles.ts';

const statusEveryMs = 1_000;

/** Joins the screen to the app: one checked channel for each action, and the status after every change. */
export function connectScreen(
  app: CounterApp,
  window: BrowserWindow,
  reportFault: (place: string, error: unknown) => void,
): () => void {
  let lastSent = '';
  const sendStatus = (): void => {
    if (window.isDestroyed() || app.closing.signal.aborted) return;
    try {
      const status = app.status();
      const text = JSON.stringify(status);
      if (text === lastSent) return;
      lastSent = text;
      window.webContents.send('pos:status', status);
    } catch (error) {
      reportFault('status', error);
    }
  };
  const isTrusted = (event: IpcMainInvokeEvent): boolean =>
    event.sender === window.webContents && event.senderFrame?.parent === null && isOwnPage(event.senderFrame.url);

  for (const name of actionNames) {
    ipcMain.handle(`pos:${name}`, async (event, input: unknown): Promise<ActionAnswer<unknown>> => {
      if (!isTrusted(event)) return { ok: false, code: 'notAllowed', message: 'Not allowed', waitSeconds: 0 };
      const answer = await runAction(app, name, input, (action: ActionName, error) => reportFault(action, error));
      sendStatus();
      return answer;
    });
  }
  window.webContents.on('did-start-loading', () => (lastSent = ''));
  const timer = setInterval(sendStatus, statusEveryMs);
  return () => {
    clearInterval(timer);
    for (const name of actionNames) ipcMain.removeHandler(`pos:${name}`);
  };
}
