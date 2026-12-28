'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactElement, ReactNode } from 'react';
import { createUuidV7 } from '@ruby/business-rules';
import type { PaperKind } from '@ruby/mobile-backend/bridge';
import type { SerialPrinter } from '@ruby/mobile-backend/printing';
import { androidBridge } from '@/shared/phone/androidApp';
import { ask } from '@/shared/phone/bridge';
import { androidSerial } from './androidSerial';

export interface PrinterState {
  /** `unsupported`: this Chrome cannot reach a Bluetooth printer. `none`: nobody chose one yet. */
  readonly state: 'unknown' | 'unsupported' | 'none' | 'chosen';
  /** Why the last paper did not come out, or null. */
  readonly problem: string | null;
  readonly isPrinting: boolean;
}

interface Printer extends PrinterState {
  /** Must be called directly from a tap (PWA-21). */
  readonly choose: () => Promise<void>;
  /** Returns true when the printer took the whole paper. That does not prove that it came out. */
  readonly print: (document: PaperKind, orderId: string | null) => Promise<boolean>;
}

const PrinterContext = createContext<Printer | null>(null);

/** Loaded after the first screen, because most taps need no printer. */
let loading: Promise<{ readonly printer: SerialPrinter; readonly code: PrintingCode }> | null = null;
type PrintingCode = typeof import('@ruby/mobile-backend/printing');
const load = () =>
  (loading ??= import('@ruby/mobile-backend/printing').then((code) => {
    const bridge = androidBridge();
    return { code, printer: bridge ? new code.SerialPrinter(androidSerial(bridge)) : new code.SerialPrinter() };
  }));

export function PrinterProvider({ children }: { readonly children: ReactNode }): ReactElement {
  const [present, setPresent] = useState<PrinterState>({ state: 'unknown', problem: null, isPrinting: false });

  useEffect(() => {
    let isGone = false;
    void load().then(async ({ printer }) => {
      const state = !printer.isSupported ? 'unsupported' : (await printer.find()) ? 'chosen' : 'none';
      if (!isGone) setPresent((now) => ({ ...now, state }));
    });
    return () => {
      isGone = true;
    };
  }, []);

  const choose = useCallback(async () => {
    const { printer, code } = await load();
    try {
      if (await printer.choose()) setPresent((now) => ({ ...now, state: 'chosen', problem: null }));
    } catch (error) {
      const problem = error instanceof code.PrintFailed ? error.message : 'The printer could not be chosen';
      setPresent((now) => ({ ...now, problem }));
    }
  }, []);

  const print = useCallback<Printer['print']>(async (document, orderId) => {
    const printJobId = createUuidV7(new Date());
    const started = await ask('startPrint', { printJobId, document, orderId });
    if (!started.ok) {
      setPresent((now) => ({ ...now, problem: started.message }));
      return false;
    }
    setPresent((now) => ({ ...now, isPrinting: true, problem: null }));
    const { code, printer } = await load();
    let problem: string | null = null;
    let state: 'sent' | 'failed' | 'unknown' = 'sent';
    try {
      await printer.send(await code.makeBytes(started.value.paper, started.value.columns));
    } catch (error) {
      problem = error instanceof Error ? error.message : 'This paper could not be made';
      state = error instanceof code.PrintFailed ? error.state : 'failed';
    }
    await ask('finishPrint', { printJobId, state });
    setPresent((now) => ({ ...now, isPrinting: false, problem }));
    return problem === null;
  }, []);

  const value = useMemo(() => ({ ...present, choose, print }), [present, choose, print]);
  return <PrinterContext value={value}>{children}</PrinterContext>;
}

export function usePrinter(): Printer {
  const printer = useContext(PrinterContext);
  if (!printer) throw new Error('The printer is not available here');
  return printer;
}
