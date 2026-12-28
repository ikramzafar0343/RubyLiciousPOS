import type {
  ActionAnswer,
  ActionInputs,
  ActionName,
  ActionResults,
  PageMessage,
  PhoneStatus,
  WorkerMessage,
} from '@ruby/mobile-backend/bridge';

/** What this window can show now. */
export type WindowState =
  | { readonly kind: 'starting' | 'openElsewhere' | 'closed' }
  | { readonly kind: 'noStorage'; readonly message: string }
  | { readonly kind: 'open'; readonly status: PhoneStatus };

export const starting: WindowState = { kind: 'starting' };

let worker: Worker | null = null;
let present: WindowState = starting;
let lastId = 0;
const waiting = new Map<number, (answer: ActionAnswer<unknown>) => void>();
const listeners = new Set<() => void>();

/** Everything that is saved or checked happens in this worker. Pages are also built without one. */
function thisPhone(): Worker {
  worker ??= startWorker();
  return worker;
}

function startWorker(): Worker {
  const started = new Worker(new URL('./phoneWorker.ts', import.meta.url), { type: 'module' });
  started.onmessage = ({ data }: MessageEvent<WorkerMessage>) => {
    if (data.kind === 'answer') {
      waiting.get(data.id)?.(data.answer);
      waiting.delete(data.id);
      return;
    }
    present = data.kind === 'status' ? { kind: 'open', status: data.status } : data;
    for (const listen of listeners) listen();
  };
  started.onerror = () => {
    present = { kind: 'noStorage', message: 'A part of the app could not be loaded. Check the internet and try again' };
    for (const listen of listeners) listen();
  };
  return started;
}

export function listenToPhone(listen: () => void): () => void {
  listeners.add(listen);
  thisPhone();
  return () => listeners.delete(listen);
}
export const presentState = (): WindowState => present;

/** Asks the phone to do one thing. The answer is typed by the name of the action. */
export function ask<Name extends ActionName>(
  name: Name,
  input: ActionInputs[Name],
): Promise<ActionAnswer<ActionResults[Name]>> {
  return new Promise((resolve) => {
    lastId += 1;
    waiting.set(lastId, (answer) => resolve(answer as ActionAnswer<ActionResults[Name]>));
    const message: PageMessage = { id: lastId, name, input };
    thisPhone().postMessage(message);
  });
}
