/**
 * What the installed Android app offers to the page (mobile-app/android). `ask` starts a step of the printer, and
 * the app answers later with `rubyAndroidAnswer`. A browser has none of this.
 */
export interface AndroidBridge {
  hasPrinter(): boolean;
  ask(callId: number, step: 'choose' | 'open' | 'write' | 'close', base64: string): void;
}

interface AndroidWindow {
  readonly rubyAndroid?: AndroidBridge;
}

/** Undefined in a browser. The app has its files inside, and until a server exists its phone works alone. */
export const androidBridge = (): AndroidBridge | undefined => (globalThis as AndroidWindow).rubyAndroid;
export const isAndroidApp = (): boolean => androidBridge() !== undefined;
