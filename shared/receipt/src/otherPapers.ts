import { expectedInDrawer, formatRupees, toPaisa, type DrawerMoney, type Paisa } from '@ruby/business-rules';
import { duplicateText } from './orderWords.ts';
import { centred, optional, words, type Paper, type PaperColumns, type PaperPart } from './paper.ts';
import { cleanText } from './printText.ts';

export interface ShiftReport {
  readonly counterName: string;
  readonly openedBy: string;
  readonly openedAt: string;
  readonly closedBy: string;
  readonly closedAt: string;
  readonly money: DrawerMoney;
  readonly countedPaisa: Paisa;
}

const amount = (text: string, value: Paisa, isBold = false): PaperPart => ({
  kind: 'amount',
  text,
  amount: formatRupees(value),
  size: 'normal',
  isBold,
});

export function shiftPaper(report: ShiftReport, copyNumber: number): Paper {
  const { money, countedPaisa } = report;
  const expected = expectedInDrawer(money);
  const difference = toPaisa(countedPaisa - expected);
  return [
    centred('SHIFT REPORT', { size: 'large', isBold: true }),
    ...optional(duplicateText(copyNumber), (text) => centred(text, { size: 'tall', isBold: true })),
    { kind: 'line' },
    words(cleanText(`Counter ${report.counterName}`)),
    words(cleanText(`Started ${report.openedAt}, ${report.openedBy}`)),
    words(cleanText(`Closed ${report.closedAt}, ${report.closedBy}`)),
    { kind: 'line' },
    amount('Cash at the start', money.openingPaisa),
    amount('Cash taken for orders', money.takenPaisa),
    amount('Given back to customers', money.refundedPaisa),
    amount('Put in', money.putInPaisa),
    amount('Taken out', money.takenOutPaisa),
    { kind: 'line' },
    amount('Should be in the drawer', expected, true),
    amount('Counted', countedPaisa, true),
    difference === 0
      ? words('Cash matches', { isBold: true })
      : amount(difference < 0 ? 'Short by' : 'Over by', toPaisa(Math.abs(difference)), true),
  ];
}

/** Shows if the paper width, the letters, Urdu and the cut are right. */
export function testPaper(restaurantName: string, columns: PaperColumns, printedAt: string): Paper {
  return [
    { kind: 'logo' },
    centred('PRINTER TEST', { size: 'large', isBold: true }),
    centred(cleanText(restaurantName)),
    centred(cleanText(printedAt)),
    { kind: 'line' },
    words('1234567890'.repeat(5).slice(0, columns)),
    words('The numbers above must fill one line exactly. If they do not, choose the other paper width in Settings.'),
    { kind: 'amount', text: 'Left edge', amount: 'Right edge', size: 'normal', isBold: false },
    words('Tall words', { size: 'tall' }),
    words('Large words', { size: 'large', isBold: true }),
    centred('\u0634\u06A9\u0631\u06CC\u06C1', { size: 'tall' }),
    { kind: 'line' },
  ];
}
