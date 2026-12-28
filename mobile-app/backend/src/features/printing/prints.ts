import { RuleError } from '@ruby/business-rules';
import { findOrder, write, type PrintRecord, type Staff, type Transaction } from '@ruby/mobile-database';
import { changedTicketLines, firstTicketLines, kitchenPaper, receiptPaper, testPaper, type Paper } from '@ruby/receipt';
import type { ActionInputs, ActionResults, PrintView } from '../../bridge/index.ts';
import { logActivity } from '../staff/approval.ts';
import { paperTime, readReceiptWords } from './receiptWords.ts';

interface Written {
  readonly paper: Paper;
  readonly copyNumber: number;
  readonly lines: PrintRecord['lines'];
  readonly orderNumber: string;
}

/**
 * Saves the paper as `sending` before the printer gets anything, so a paper that was cut off is never forgotten
 * (PRN-02). The words come from the saved order, never from the screen (PRN-21).
 */
export const startPrint = (
  database: IDBDatabase,
  { printJobId, document, orderId }: ActionInputs['startPrint'],
  staff: Staff,
  now: Date,
): Promise<ActionResults['startPrint']> =>
  write(database, async (tables) => {
    const columns = (await tables.setting('printColumns')) ?? 48;
    const createdAt = now.toISOString();
    const written: Written =
      document === 'test_page' || orderId === null
        ? {
            paper: testPaper((await readReceiptWords(tables)).name, columns, paperTime(createdAt)),
            copyNumber: 1,
            lines: [],
            orderNumber: '',
          }
        : await writeOrderPaper(tables, document, orderId, createdAt);
    const { paper, copyNumber, lines, orderNumber } = written;
    await tables.add('prints', { printJobId, document, orderId, copyNumber, state: 'sending', lines, createdAt });
    if (copyNumber > 1)
      await logActivity(tables, staff, 'reprinted', printJobId, `${orderNumber}, copy ${copyNumber}`, now);
    return { paper, columns, copyNumber };
  });

async function writeOrderPaper(
  tables: Transaction,
  document: 'receipt' | 'kitchen_ticket',
  orderId: string,
  createdAt: string,
): Promise<Written> {
  const order = await findOrder(tables, orderId);
  const record = await tables.get('orders', orderId);
  if (!order || !record) throw new RuleError('orderNotFound', 'This order is not here any more');
  const { orderNumber } = order;
  const earlier = (await tables.find('prints', 'orderId', orderId))
    .filter((print) => print.document === document && print.state !== 'failed')
    .toSorted((left, right) => (left.createdAt < right.createdAt ? -1 : 1));

  if (document === 'receipt') {
    const copyNumber = earlier.length + 1;
    const staffName = (await tables.get('staff', record.createdBy))?.name ?? '';
    const paper = receiptPaper({
      heading: await readReceiptWords(tables),
      order: { ...order, staffName, payments: record.payments },
      orderedAt: paperTime(order.createdAt),
      copyNumber,
    });
    return { paper, copyNumber, lines: order.lines, orderNumber };
  }

  const last = earlier.at(-1);
  // A cancelled order has nothing to cook any more.
  const lines = order.stage === 'cancelled' ? [] : order.lines;
  const changes = last ? changedTicketLines(last.lines, lines) : [];
  if (lines.length === 0 && changes.length === 0) {
    throw new RuleError('nothingToCook', 'This order is cancelled, so the kitchen needs no ticket');
  }
  const since = earlier.filter((print) => changedTicketLines(print.lines, lines).length === 0).length;
  const copyNumber = changes.length > 0 ? 1 : since + 1;
  const paper = kitchenPaper({
    ...order,
    sentAt: paperTime(createdAt),
    lines: changes.length > 0 ? changes : firstTicketLines(lines),
    copyNumber,
  });
  return { paper, copyNumber, lines, orderNumber };
}

/** What really happened to the paper. A person who looked at the printer can still correct `unknown`. */
export const finishPrint = (database: IDBDatabase, { printJobId, state }: ActionInputs['finishPrint']): Promise<void> =>
  write(database, async (tables) => {
    const print = await tables.get('prints', printJobId);
    if (print && (print.state === 'sending' || print.state === 'unknown')) {
      await tables.put('prints', { ...print, state });
    }
  });

/** The app was closed while a paper was on its way. It is never sent again by itself (PRN-04). */
export const giveUpOpenPrints = (database: IDBDatabase): Promise<void> =>
  write(database, async (tables) => {
    for (const print of await tables.find('prints', 'state', 'sending')) {
      await tables.put('prints', { ...print, state: 'unknown' });
    }
  });

/** The newest first. */
export async function readPrints(tables: Transaction, orderId: string | null): Promise<PrintView[]> {
  const prints =
    orderId === null
      ? await tables.find('prints', 'state', 'unknown')
      : await tables.find('prints', 'orderId', orderId);
  const views: PrintView[] = [];
  for (const { printJobId, document, copyNumber, state, createdAt, ...print } of prints) {
    const order = print.orderId === null ? undefined : await tables.get('orders', print.orderId);
    const orderNumber = order?.orderNumber ?? null;
    views.push({ printJobId, document, orderId: print.orderId, copyNumber, state, createdAt, orderNumber });
  }
  return views.toSorted((left, right) => (left.createdAt < right.createdAt ? 1 : -1));
}
