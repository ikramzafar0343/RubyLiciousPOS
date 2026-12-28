import type { Paisa } from '@ruby/business-rules';
import type { PaymentMethod } from '@ruby/contracts';
import type { SqliteDatabase } from '../connection/sqliteDatabase.ts';

export type PrintDocument = 'receipt' | 'kitchen_ticket' | 'shift_report' | 'test_page' | 'drawer';
/** `sent` means that Windows or the printer took the bytes. Only `confirmed` means that it printed (PRN-03). */
export type PrintState = 'queued' | 'sending' | 'sent' | 'confirmed' | 'failed' | 'unknown';

export interface PrintJob {
  readonly printJobId: string;
  readonly document: PrintDocument;
  readonly orderId: string | null;
  readonly paperId: string;
  readonly copyNumber: number;
  /** JSON, or null when the paper is read from the saved order. */
  readonly content: string | null;
  readonly state: PrintState;
  readonly problem: string | null;
  readonly createdAt: string;
  readonly settledAt: string | null;
}

const jobColumns = `print_job_id AS printJobId, document, order_id AS orderId, paper_id AS paperId,
  copy_number AS copyNumber, content, state, problem, created_at AS createdAt, settled_at AS settledAt`;

export function insertPrintJob(
  database: SqliteDatabase,
  job: Pick<PrintJob, 'printJobId' | 'document' | 'orderId' | 'paperId' | 'content' | 'createdAt'>,
): void {
  database
    .prepare(
      `INSERT INTO print_jobs (print_job_id, document, order_id, paper_id, copy_number, content, state, created_at)
       VALUES (?, ?, ?, ?, (SELECT coalesce(max(copy_number), 0) + 1 FROM print_jobs WHERE paper_id = ?), ?,
               'queued', ?)`,
    )
    .run(job.printJobId, job.document, job.orderId, job.paperId, job.paperId, job.content, job.createdAt);
}

export function findPrintJob(database: SqliteDatabase, printJobId: string): PrintJob | undefined {
  return database.prepare(`SELECT ${jobColumns} FROM print_jobs WHERE print_job_id = ?`).get(printJobId) as
    PrintJob | undefined;
}

/** The oldest waiting job. The drawer goes first, because a person waits for it with cash in the hand. */
export function nextPrintJob(database: SqliteDatabase): PrintJob | undefined {
  return database
    .prepare(
      `SELECT ${jobColumns} FROM print_jobs WHERE state = 'queued'
       ORDER BY document = 'drawer' DESC, created_at, rowid LIMIT 1`,
    )
    .get() as PrintJob | undefined;
}

export function savePrintState(
  database: SqliteDatabase,
  printJobId: string,
  state: PrintState,
  problem: string | null = null,
): void {
  database
    .prepare('UPDATE print_jobs SET state = ?, problem = ? WHERE print_job_id = ?')
    .run(state, problem, printJobId);
}

export function settlePrintJob(database: SqliteDatabase, printJobId: string, state: PrintState, at: string): void {
  database.prepare('UPDATE print_jobs SET state = ?, settled_at = ? WHERE print_job_id = ?').run(state, at, printJobId);
}

/** Prints a paper that never reached the printer, as if it was asked for now. */
export function requeuePrintJob(database: SqliteDatabase, printJobId: string, at: string): void {
  database
    .prepare("UPDATE print_jobs SET state = 'queued', problem = NULL, created_at = ? WHERE print_job_id = ?")
    .run(at, printJobId);
}

/** After a crash nobody knows if the paper came out, so a person is asked (PRN-04). */
export function stopInterruptedPrints(database: SqliteDatabase): void {
  database.exec("UPDATE print_jobs SET state = 'unknown', problem = 'interrupted' WHERE state = 'sending'");
}

/** Late papers confuse the kitchen and the customer, so they wait for a person instead of coming out by surprise. */
export function failOldPrintJobs(database: SqliteDatabase, before: string): void {
  database
    .prepare("UPDATE print_jobs SET state = 'failed', problem = 'tooOld' WHERE state = 'queued' AND created_at < ?")
    .run(before);
}

export interface PrintCounts {
  readonly waiting: number;
  /** Papers that a person must look at. */
  readonly toCheck: number;
}

export function countPrintJobs(database: SqliteDatabase): PrintCounts {
  return database
    .prepare(
      `SELECT (SELECT count(*) FROM print_jobs WHERE state IN ('queued', 'sending')) AS waiting,
              (SELECT count(*) FROM print_jobs
               WHERE state IN ('failed', 'unknown') AND settled_at IS NULL) AS toCheck`,
    )
    .get() as PrintCounts;
}

export interface PaperView extends Omit<PrintJob, 'content' | 'paperId'> {
  readonly orderNumber: string | null;
}

const paperColumns = `print_job_id AS printJobId, document, print_jobs.order_id AS orderId, copy_number AS copyNumber,
  state, problem, print_jobs.created_at AS createdAt, settled_at AS settledAt, order_number AS orderNumber`;
const paperTables = 'print_jobs LEFT JOIN orders ON orders.order_id = print_jobs.order_id';

/** The papers that need a person, oldest first. */
export function readPapersToCheck(database: SqliteDatabase, limit: number): PaperView[] {
  return database
    .prepare(
      `SELECT ${paperColumns} FROM ${paperTables} WHERE state IN ('failed', 'unknown') AND settled_at IS NULL
       ORDER BY print_jobs.created_at, print_jobs.rowid LIMIT ?`,
    )
    .all(limit) as PaperView[];
}

/** The newest papers of one order. */
export function readPapersOfOrder(database: SqliteDatabase, orderId: string): PaperView[] {
  return database
    .prepare(
      `SELECT ${paperColumns} FROM ${paperTables} WHERE print_jobs.order_id = ?
       ORDER BY print_jobs.created_at DESC, print_jobs.rowid DESC LIMIT 20`,
    )
    .all(orderId) as PaperView[];
}

/** The first paper of this kind for an order, if there was one. */
export function findFirstPaper(database: SqliteDatabase, orderId: string, document: PrintDocument): string | undefined {
  const row = database
    .prepare('SELECT paper_id AS id FROM print_jobs WHERE order_id = ? AND document = ? ORDER BY rowid LIMIT 1')
    .get(orderId, document);
  return (row as { id: string } | undefined)?.id;
}

export interface ReceiptFacts {
  readonly staffName: string;
  readonly payments: ReadonlyArray<{
    readonly method: PaymentMethod;
    readonly amountPaisa: Paisa;
    readonly tenderedPaisa: Paisa | null;
  }>;
}

/** What a receipt needs and no screen shows: who served, and every payment. */
export function readReceiptFacts(database: SqliteDatabase, orderId: string): ReceiptFacts {
  const row = database
    .prepare('SELECT name AS staffName FROM orders JOIN staff ON staff_id = created_by WHERE order_id = ?')
    .get(orderId) as { staffName: string } | undefined;
  const payments = database
    .prepare(
      `SELECT method, amount_paisa AS amountPaisa, tendered_paisa AS tenderedPaisa FROM payments
       WHERE order_id = ? ORDER BY taken_at, payment_id`,
    )
    .all(orderId) as ReceiptFacts['payments'];
  return { staffName: row?.staffName ?? '', payments };
}
