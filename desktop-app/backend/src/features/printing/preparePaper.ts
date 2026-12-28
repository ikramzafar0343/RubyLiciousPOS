import { RuleError } from '@ruby/business-rules';
import {
  findOrder,
  readPrinterChoices,
  readReceiptFacts,
  readReceiptWords,
  type PrintJob,
  type SqliteDatabase,
} from '@ruby/desktop-database';
import {
  encodeDrawer,
  encodePaper,
  kitchenPaper,
  receiptPaper,
  shiftPaper,
  testPaper,
  textsToDraw,
  widthInDots,
  type Paper,
  type Picture,
  type ShiftReport,
  type TextToDraw,
  type TicketLine,
} from '@ruby/receipt';

/** Draws what a printer has no letters for. The shell does it with the fonts of Windows. */
export interface PaperArtist {
  readonly drawTexts: (texts: readonly TextToDraw[], widthDots: number) => Promise<ReadonlyMap<string, Picture>>;
  readonly drawLogo: () => Promise<Picture | null>;
}

/** The restaurant is in Pakistan, whatever the clock settings of the PC are. */
const timeFormat = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
  timeZone: 'Asia/Karachi',
});
export const paperTime = (instant: string): string => timeFormat.format(new Date(instant));

/** Makes the bytes of one job from what is saved now. It throws when the paper would be wrong. */
export async function preparePaper(database: SqliteDatabase, artist: PaperArtist, job: PrintJob): Promise<Uint8Array> {
  if (job.document === 'drawer') return encodeDrawer();
  const { columns } = readPrinterChoices(database);
  const paper = writePaper(database, job, columns);
  const texts = textsToDraw(paper);
  const hasLogo = paper.some(({ kind }) => kind === 'logo');
  return encodePaper(paper, columns, {
    texts: texts.length === 0 ? new Map() : await artist.drawTexts(texts, widthInDots(columns)),
    logo: hasLogo ? await artist.drawLogo() : null,
  });
}

function writePaper(database: SqliteDatabase, job: PrintJob, columns: 42 | 48): Paper {
  const { copyNumber } = job;
  if (job.document === 'test_page') {
    return testPaper(readReceiptWords(database).name, columns, paperTime(job.createdAt));
  }
  if (job.document === 'shift_report') return shiftPaper(contentOf(job) as ShiftReport, copyNumber);
  const order = job.orderId === null ? undefined : findOrder(database, job.orderId);
  if (!order) throw new RuleError('orderNotFound', 'This order is not here any more');
  if (job.document === 'kitchen_ticket') {
    return kitchenPaper({
      ...order,
      sentAt: paperTime(job.createdAt),
      lines: contentOf(job) as TicketLine[],
      copyNumber,
    });
  }
  return receiptPaper({
    heading: readReceiptWords(database),
    order: { ...order, ...readReceiptFacts(database, order.orderId) },
    orderedAt: paperTime(order.createdAt),
    copyNumber,
  });
}

/** Only this app writes the content, in the same version of the database. */
function contentOf(job: PrintJob): unknown {
  if (job.content === null) throw new RuleError('paperEmpty', 'This paper has no words');
  return JSON.parse(job.content);
}
