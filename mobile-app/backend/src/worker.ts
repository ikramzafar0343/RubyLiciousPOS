import { DatabaseBlocked, openDatabase } from '@ruby/mobile-database';
import { PhoneApp } from './app/phoneApp.ts';
import { runAction } from './app/runAction.ts';
import type { PageMessage, PhoneStatus, WorkerMessage } from './bridge/index.ts';
import { createPhoneCloud } from './cloud/phoneCloud.ts';
import { giveUpOpenPrints } from './features/printing/prints.ts';

/** The part of a worker that is used here. The types of a page and of a worker cannot be loaded together. */
interface Worker {
  postMessage(message: WorkerMessage): void;
  addEventListener(kind: 'message', listen: (event: MessageEvent<PageMessage>) => void): void;
}

const lockName = 'ruby-licious-pos';
/** The page was already told why the data could not be opened. */
const ignore = (): void => undefined;
const lookEveryMs = 15_000;

/**
 * Starts everything that is not a screen. It runs in a worker, so checking a PIN or syncing 500 orders never
 * makes the screen wait.
 */
export function startWorker(worker: Worker): void {
  const starting = holdTheOnlyWindow(() => worker.postMessage({ kind: 'openElsewhere' })).then(() => openApp(worker));
  // Messages can arrive while the data is still being opened.
  worker.addEventListener('message', ({ data: { id, name, input } }) => {
    void starting.then(async (app) => {
      const answer = await runAction(app, name, input as never);
      worker.postMessage({ kind: 'answer', id, answer });
      await app.tellStatus();
    }, ignore);
  });
  starting.catch((error: unknown) => {
    const message = error instanceof DatabaseBlocked ? error.message : 'Free some space on this phone and try again';
    worker.postMessage({ kind: 'noStorage', message });
  });
}

/**
 * Only one window may sell, or two carts could use the data at once (PWA-15). The lock is held until this window
 * is closed. A second window waits and goes on by itself when the first one is gone.
 */
async function holdTheOnlyWindow(onOpenElsewhere: () => void): Promise<void> {
  const hold = (options: LockOptions): Promise<boolean> =>
    new Promise((resolve) => {
      void navigator.locks.request(lockName, options, (lock) => {
        resolve(lock !== null);
        return lock ? new Promise<never>(() => undefined) : undefined;
      });
    });
  if (await hold({ ifAvailable: true })) return;
  onOpenElsewhere();
  await hold({});
}

async function openApp(worker: Worker): Promise<PhoneApp> {
  const database = await openDatabase({}, () => worker.postMessage({ kind: 'closed' }));
  const cloud = createPhoneCloud((path, init) => fetch(path, init));
  const app = new PhoneApp(database, cloud, {
    onStatus: (status) => worker.postMessage({ kind: 'status', status }),
    readStorage,
  });
  await app.tidyUp();
  await giveUpOpenPrints(database);
  await app.connect();
  await app.tellStatus();
  // An unused phone locks by itself, and a new business day begins, without anybody touching it.
  setInterval(() => void app.tellStatus(), lookEveryMs);
  return app;
}

async function readStorage(): Promise<PhoneStatus['storage']> {
  const { quota, usage } = await navigator.storage.estimate();
  const free = quota === undefined || usage === undefined ? null : Math.floor((quota - usage) / 1_000_000);
  return { isProtected: await navigator.storage.persisted(), freeMegabytes: free };
}
