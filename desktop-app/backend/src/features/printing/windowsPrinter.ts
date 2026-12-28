import { promisify } from 'node:util';
import { sendLimitMs, type Printer, type PrinterProblem, type PrintResult } from './printer.ts';

/** The few functions of the Windows print service that a paper needs. Every one may take long, so none blocks. */
export interface Spooler {
  /** Null when Windows has no printer with this name. */
  readonly open: (printerName: string) => Promise<bigint | null>;
  readonly readPrinter: (printer: bigint) => Promise<{ readonly status: number; readonly attributes: number } | null>;
  /** Hands over one raw document. Returns its number, or 0 when nothing was handed over. */
  readonly write: (
    printer: bigint,
    bytes: Uint8Array,
  ) => Promise<{ readonly jobId: number; readonly isWhole: boolean }>;
  /** The status bits of a document, or null when it has left the queue. */
  readonly readJob: (printer: bigint, jobId: number) => Promise<number | null>;
  readonly removeJob: (printer: bigint, jobId: number) => Promise<void>;
  readonly close: (printer: bigint) => Promise<void>;
}

const statusProblems: ReadonlyArray<readonly [number, PrinterProblem]> = [
  [0x400000, 'coverOpen'],
  [0x10 | 0x40, 'paperOut'],
  [0x80 | 0x1000, 'offline'],
  [0x1 | 0x2 | 0x8 | 0x100000, 'printerError'],
];
const workOffline = 0x400;
const jobProblems: ReadonlyArray<readonly [number, PrinterProblem]> = [
  [0x40, 'paperOut'],
  [0x20, 'offline'],
  [0x2 | 0x200 | 0x400, 'printerError'],
];
const jobIsPrinted = 0x80 | 0x1000;

const problemOf = (bits: number, table: typeof jobProblems): PrinterProblem | null =>
  table.find(([mask]) => (bits & mask) !== 0)?.[1] ?? null;

/** A document of an earlier paper that Windows still holds. The next paper must wait for it. */
let unfinished: Promise<unknown> | null = null;

/**
 * A printer that is installed in Windows, by USB or Bluetooth. Windows only says that it took the bytes, so the best
 * result is `sent` (PRN-03).
 */
export function windowsPrinter(spooler: Spooler, printerName: string, limitMs = sendLimitMs): Printer {
  return {
    print: async (bytes) => {
      if (unfinished) return { kind: 'notSent', problem: 'printerBusy' };
      const work = printRaw(spooler, printerName, bytes, limitMs);
      unfinished = work;
      const release = (): void => {
        unfinished = null;
      };
      work.then(release, release);
      return within(work, limitMs * 2);
    },
  };
}

async function within(work: Promise<PrintResult>, limitMs: number): Promise<PrintResult> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<PrintResult>((resolve) => {
    timer = setTimeout(() => resolve({ kind: 'unknown', problem: 'tooSlow' }), limitMs);
  });
  try {
    return await Promise.race([work, late]);
  } finally {
    clearTimeout(timer);
  }
}

async function printRaw(spooler: Spooler, name: string, bytes: Uint8Array, limitMs: number): Promise<PrintResult> {
  const printer = await spooler.open(name);
  if (printer === null) return { kind: 'notSent', problem: 'printerMissing' };
  try {
    const state = await spooler.readPrinter(printer);
    const problem = state && (state.attributes & workOffline ? 'offline' : problemOf(state.status, statusProblems));
    if (problem) return { kind: 'notSent', problem };
    const { jobId, isWhole } = await spooler.write(printer, bytes);
    if (jobId === 0) return { kind: 'notSent', problem: 'windowsRefused' };
    if (!isWhole) {
      await spooler.removeJob(printer, jobId);
      return { kind: 'unknown', problem: 'windowsRefused' };
    }
    return await followJob(spooler, printer, jobId, limitMs);
  } finally {
    await spooler.close(printer);
  }
}

/** Waits until the document has left the queue of Windows. One that is stuck is removed, so it cannot come out later. */
async function followJob(spooler: Spooler, printer: bigint, jobId: number, limitMs: number): Promise<PrintResult> {
  const end = Date.now() + limitMs;
  let lastBits = 0;
  while (Date.now() < end) {
    const bits = await spooler.readJob(printer, jobId);
    if (bits === null || bits & jobIsPrinted) return { kind: 'sent' };
    lastBits = bits;
    await promisify(setTimeout)(200);
  }
  await spooler.removeJob(printer, jobId);
  return { kind: 'unknown', problem: problemOf(lastBits, jobProblems) ?? 'tooSlow' };
}
