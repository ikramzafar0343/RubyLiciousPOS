import { RuleError } from '@ruby/business-rules';
import {
  countPrintJobs,
  failOldPrintJobs,
  isPrinterChosen,
  nextPrintJob,
  readPrinterChoices,
  savePrintState,
  settlePrintJob,
  stopInterruptedPrints,
  type PrinterChoices,
  type PrintJob,
  type SqliteDatabase,
} from '@ruby/desktop-database';
import { preparePaper, type PaperArtist } from './preparePaper.ts';
import type { Printer, PrintResult } from './printer.ts';

export interface PrintDeskParts {
  readonly database: SqliteDatabase;
  readonly artist: PaperArtist;
  readonly openPrinter: (choices: PrinterChoices) => Printer;
  readonly now: () => Date;
  readonly reportFault: (place: string, error: unknown) => void;
}

export interface PrinterStatus {
  readonly isChosen: boolean;
  /** Why the last paper did not print, or null. */
  readonly problem: string | null;
  readonly waiting: number;
  /** Papers that a person must look at. */
  readonly toCheck: number;
  /** Goes up with every change, so a screen knows when to read again. */
  readonly changes: number;
}

const retryMs = 5_000;
/** A ticket that is half an hour late does more harm than good, so a person decides about it. */
const paperLastsMs = 30 * 60_000;

/** Prints the waiting papers one after the other (PRN-06). Selling never waits for it. */
export class PrintDesk {
  private readonly parts: PrintDeskParts;
  private readonly finished: Promise<void>;
  private isStopping = false;
  private problem: string | null = null;
  private changes = 0;
  private lastChoices = '';
  private wakesAsked = 0;
  private endPause: (() => void) | null = null;

  constructor(parts: PrintDeskParts) {
    this.parts = parts;
    stopInterruptedPrints(parts.database);
    this.finished = this.run();
  }

  /** Call after a paper is added or the printer is changed. */
  wake(): void {
    this.changes += 1;
    this.wakesAsked += 1;
    this.endPause?.();
  }

  /** Lets the present paper finish. The others wait for the next start. */
  stop(): Promise<void> {
    this.isStopping = true;
    this.endPause?.();
    return this.finished;
  }

  status(): PrinterStatus {
    const { database } = this.parts;
    return {
      isChosen: isPrinterChosen(readPrinterChoices(database)),
      problem: this.problem,
      ...countPrintJobs(database),
      changes: this.changes,
    };
  }

  private async run(): Promise<void> {
    while (!this.isStopped()) {
      const wakesBefore = this.wakesAsked;
      const isPrinted = await this.printNextSafely();
      const isAsked = this.wakesAsked !== wakesBefore || (isPrinted && this.hasMore());
      if (!isAsked && !this.isStopped()) await this.pause();
    }
  }

  private isStopped(): boolean {
    return this.isStopping;
  }

  private hasMore(): boolean {
    return nextPrintJob(this.parts.database) !== undefined;
  }

  private pause(): Promise<void> {
    return new Promise((resolve) => {
      const finish = (): void => {
        clearTimeout(timer);
        this.endPause = null;
        resolve();
      };
      const timer = setTimeout(finish, retryMs);
      this.endPause = finish;
    });
  }

  /** A local fault, such as a full disk, must not end the desk. It is tried again after the pause. */
  private async printNextSafely(): Promise<boolean> {
    try {
      return await this.printNext();
    } catch (error) {
      this.parts.reportFault('print', error);
      return false;
    }
  }

  /** True when a paper was finished, in a good or a bad way. False when there is nothing to do now. */
  private async printNext(): Promise<boolean> {
    const { database, openPrinter, now } = this.parts;
    const choices = readPrinterChoices(database);
    this.forgetOldProblem(choices);
    if (!isPrinterChosen(choices)) return false;
    failOldPrintJobs(database, new Date(now().getTime() - paperLastsMs).toISOString());
    const job = nextPrintJob(database);
    if (!job) return false;
    const bytes = await this.prepare(job);
    if (!bytes) return true;
    this.save(job, 'sending', job.problem);
    let result: PrintResult;
    try {
      result = await openPrinter(choices).print(bytes);
    } catch (error) {
      this.parts.reportFault('printer', error);
      result = { kind: 'unknown', problem: 'connectionLost' };
    }
    return this.finish(job, result);
  }

  /** A problem of the last printer says nothing about another one. */
  private forgetOldProblem({ connection, printerName, address }: PrinterChoices): void {
    const present = JSON.stringify([connection, printerName, address]);
    if (present === this.lastChoices) return;
    this.lastChoices = present;
    this.problem = null;
    this.changes += 1;
  }

  private async prepare(job: PrintJob): Promise<Uint8Array | null> {
    try {
      return await preparePaper(this.parts.database, this.parts.artist, job);
    } catch (error) {
      // The same paper would fail again, so a person must look at it. The other papers go on.
      if (!(error instanceof RuleError)) this.parts.reportFault('preparePaper', error);
      this.save(job, 'failed', error instanceof RuleError ? error.code : 'paperFault');
      return null;
    }
  }

  private finish(job: PrintJob, result: PrintResult): boolean {
    const { database, now } = this.parts;
    if (result.kind === 'sent' || result.kind === 'confirmed') {
      this.problem = null;
      this.save(job, result.kind, null);
      return true;
    }
    this.problem = result.problem;
    // A drawer that opens later by itself is not safe, and a test is over when it fails.
    if (job.document === 'drawer' || job.document === 'test_page') {
      this.save(job, result.kind === 'unknown' ? 'unknown' : 'failed', result.problem);
      settlePrintJob(database, job.printJobId, result.kind === 'unknown' ? 'unknown' : 'failed', now().toISOString());
      return true;
    }
    if (result.kind === 'unknown') {
      this.save(job, 'unknown', result.problem);
      return true;
    }
    this.save(job, 'queued', result.problem);
    return false;
  }

  private save(job: PrintJob, state: PrintJob['state'], problem: string | null): void {
    savePrintState(this.parts.database, job.printJobId, state, problem);
    this.changes += 1;
  }
}
