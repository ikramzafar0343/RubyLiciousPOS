import { contextBridge, ipcRenderer } from 'electron';
import { actionNames } from '../bridge/actionNames.ts';

/** The only door between the screen and this PC. The screen gets these functions and nothing else (ELE-09). */
const actions = Object.fromEntries(
  actionNames.map((name) => [name, (input: unknown) => ipcRenderer.invoke(`pos:${name}`, input)]),
);
contextBridge.exposeInMainWorld('counter', {
  ...actions,
  onStatus: (listener: (status: unknown) => void) => {
    const pass = (_event: unknown, status: unknown): void => listener(status);
    ipcRenderer.on('pos:status', pass);
    return () => void ipcRenderer.removeListener('pos:status', pass);
  },
});
