import type { Serial, SerialPort } from '@ruby/mobile-backend/printing';
import type { AndroidBridge } from '@/shared/phone/androidApp';

type Step = Parameters<AndroidBridge['ask']>[1];
type Outcome = 'done' | 'cancelled' | 'failed';
interface AnswerWindow {
  rubyAndroidAnswer?: (callId: number, outcome: Outcome) => void;
}

/** Gives the Bluetooth of the Android app the same shape as Web Serial, so one printer code serves both. */
export function androidSerial(bridge: AndroidBridge): Serial {
  const waiting = new Map<number, (outcome: Outcome) => void>();
  let lastId = 0;
  (globalThis as AnswerWindow).rubyAndroidAnswer = (callId, outcome) => {
    waiting.get(callId)?.(outcome);
    waiting.delete(callId);
  };
  const ask = async (step: Step, bytes: Uint8Array = new Uint8Array()): Promise<void> => {
    const outcome = await new Promise<Outcome>((resolve) => {
      lastId += 1;
      waiting.set(lastId, resolve);
      bridge.ask(lastId, step, btoa(String.fromCharCode(...bytes)));
    });
    if (outcome === 'cancelled') throw new DOMException('No printer was chosen', 'NotFoundError');
    if (outcome === 'failed') throw new Error(`The printer did not do this: ${step}`);
  };

  let writable: WritableStream<Uint8Array> | null = null;
  const port: SerialPort = {
    open: async () => {
      await ask('open');
      writable = new WritableStream({ write: (piece) => ask('write', piece) });
    },
    close: async () => {
      writable = null;
      await ask('close');
    },
    get writable() {
      return writable;
    },
  };
  return {
    getPorts: () => Promise.resolve(bridge.hasPrinter() ? [port] : []),
    requestPort: async () => {
      await ask('choose');
      return port;
    },
  };
}
