import type { PrinterFault } from '@ruby/receipt';

export type PrinterProblem =
  PrinterFault | 'notReachable' | 'printerMissing' | 'printerBusy' | 'connectionLost' | 'tooSlow' | 'windowsRefused';

/** `notSent` is safe to try again. After `unknown` only a person can say if the paper came out (PRN-04). */
export type PrintResult =
  | { readonly kind: 'confirmed' }
  | { readonly kind: 'sent' }
  | { readonly kind: 'notSent'; readonly problem: PrinterProblem }
  | { readonly kind: 'unknown'; readonly problem: PrinterProblem };

/** One 80 mm printer. It gets one paper at a time (PRN-06). */
export interface Printer {
  readonly print: (bytes: Uint8Array) => Promise<PrintResult>;
}

export const connectLimitMs = 5_000;
export const sendLimitMs = 15_000;
