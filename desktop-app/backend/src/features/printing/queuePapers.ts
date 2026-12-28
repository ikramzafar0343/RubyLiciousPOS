import { createUuidV7, RuleError } from '@ruby/business-rules';
import type { OrderLinePayload } from '@ruby/contracts';
import {
  findFirstPaper,
  findOrder,
  findPrintJob,
  inTransaction,
  insertPrintJob,
  isPrinterChosen,
  readPrinterChoices,
  requeuePrintJob,
  settlePrintJob,
  type PrintDocument,
  type PrinterChoices,
  type SqliteDatabase,
  type Staff,
} from '@ruby/desktop-database';
import { changedTicketLines, firstTicketLines, type ShiftReport, type TicketLine } from '@ruby/receipt';
import { logActivity } from '../staff/approval.ts';

interface NewPaper {
  readonly document: PrintDocument;
  readonly orderId?: string | null;
  /** Set for another print of the same paper. */
  readonly paperId?: string | undefined;
  readonly content?: string | null;
}

function addPaper(database: SqliteDatabase, paper: NewPaper, now: Date): void {
  const printJobId = createUuidV7(now);
  insertPrintJob(database, {
    printJobId,
    document: paper.document,
    orderId: paper.orderId ?? null,
    paperId: paper.paperId ?? printJobId,
    content: paper.content ?? null,
    createdAt: now.toISOString(),
  });
}

/** What happened to an order that a paper or the drawer may be needed for. */
export interface OrderEvent {
  readonly orderId: string;
  /** What the kitchen had before, or null when it did not have this order. */
  readonly kitchenHad: readonly OrderLinePayload[] | null;
  /** What the kitchen must cook now, or null when it must not cook this order. */
  readonly kitchenNeeds: readonly OrderLinePayload[] | null;
  /** The customer has just paid everything. */
  readonly isPaidNow: boolean;
  /** Cash is taken or given back. */
  readonly isCashMoved: boolean;
}

/**
 * Call inside the transaction that saves the sale. The papers are printed later, and a printer fault never touches
 * the sale (PRN-01). Without a chosen printer no paper is made.
 */
export function queueOrderPapers(database: SqliteDatabase, event: OrderEvent, now: Date): void {
  const choices = readPrinterChoices(database);
  if (!isPrinterChosen(choices)) return;
  const { orderId } = event;
  if (event.isCashMoved) queueDrawer(database, choices, now);
  const ticket = ticketLines(event);
  if (choices.printsKitchenTicket && ticket.length > 0) {
    addPaper(database, { document: 'kitchen_ticket', orderId, content: JSON.stringify(ticket) }, now);
  }
  if (choices.printsReceipt && event.isPaidNow) addPaper(database, { document: 'receipt', orderId }, now);
}

function ticketLines({ kitchenHad, kitchenNeeds }: OrderEvent): TicketLine[] {
  if (kitchenHad) return changedTicketLines(kitchenHad, kitchenNeeds ?? []);
  return kitchenNeeds ? firstTicketLines(kitchenNeeds) : [];
}

/** The drawer opens only after cash is saved (PRN-26). Call inside that transaction. */
export function openDrawerForCash(database: SqliteDatabase, now: Date): void {
  const choices = readPrinterChoices(database);
  if (isPrinterChosen(choices)) queueDrawer(database, choices, now);
}

function queueDrawer(database: SqliteDatabase, choices: PrinterChoices, now: Date): void {
  if (choices.opensDrawer) addPaper(database, { document: 'drawer' }, now);
}

export function queueShiftReport(database: SqliteDatabase, report: ShiftReport, now: Date): void {
  const choices = readPrinterChoices(database);
  if (!isPrinterChosen(choices) || !choices.printsShiftReport) return;
  addPaper(database, { document: 'shift_report', content: JSON.stringify(report) }, now);
}

function requirePrinter(database: SqliteDatabase): PrinterChoices {
  const choices = readPrinterChoices(database);
  if (isPrinterChosen(choices)) return choices;
  throw new RuleError('printerNotSetUp', 'No printer is set up. A manager can do this in Settings, Printer and sync');
}

export function queueTestPage(database: SqliteDatabase, now: Date): void {
  requirePrinter(database);
  addPaper(database, { document: 'test_page' }, now);
}

/** A person asks for a paper of an order. The second and later ones say DUPLICATE and are logged (PRN-05). */
export function printOrderPaper(
  database: SqliteDatabase,
  { orderId, document }: { readonly orderId: string; readonly document: 'receipt' | 'kitchen_ticket' },
  staff: Staff,
  now: Date,
): void {
  requirePrinter(database);
  inTransaction(database, () => {
    const order = findOrder(database, orderId);
    if (!order) throw new RuleError('orderNotFound', 'This order is not here any more');
    if (document === 'kitchen_ticket' && order.stage === 'cancelled') {
      throw new RuleError('orderCancelled', 'A cancelled order is not cooked');
    }
    const paperId = findFirstPaper(database, orderId, document);
    const content = document === 'kitchen_ticket' ? JSON.stringify(firstTicketLines(order.lines)) : null;
    addPaper(database, { document, orderId, paperId, content }, now);
    logActivity(
      database,
      staff,
      paperId === undefined ? 'paperPrinted' : 'paperReprinted',
      orderId,
      `${order.orderNumber}, ${document === 'receipt' ? 'receipt' : 'kitchen ticket'}`,
      now,
    );
  });
}

export type PaperAnswer = 'printed' | 'printAgain' | 'notNeeded';

/** A person saw what came out of the printer. Only then may an uncertain paper be printed a second time (PRN-04). */
export function settlePaper(
  database: SqliteDatabase,
  { printJobId, answer }: { readonly printJobId: string; readonly answer: PaperAnswer },
  staff: Staff,
  now: Date,
): void {
  if (answer === 'printAgain') requirePrinter(database);
  inTransaction(database, () => {
    const job = findPrintJob(database, printJobId);
    // A second tap on the same answer must not print a second time.
    if (!job || job.settledAt !== null || (job.state !== 'failed' && job.state !== 'unknown')) return;
    const at = now.toISOString();
    if (answer === 'printAgain' && job.state === 'failed') {
      // Nothing of it was sent, so it is still the same paper and no duplicate.
      requeuePrintJob(database, printJobId, at);
      return;
    }
    settlePrintJob(database, printJobId, answer === 'printed' ? 'confirmed' : job.state, at);
    if (answer !== 'printAgain') return;
    addPaper(database, job, now);
    logActivity(database, staff, 'paperReprinted', job.orderId ?? printJobId, job.document, now);
  });
}
