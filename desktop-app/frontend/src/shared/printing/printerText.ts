import type { CounterStatus, PaperView } from '@ruby/desktop-backend/bridge';

const problems: Readonly<Record<string, string>> = {
  paperOut: 'The paper is finished',
  coverOpen: 'The cover is open',
  offline: 'The printer is not ready',
  printerError: 'The printer shows an error',
  notReachable: 'The printer does not answer. Is it on and connected?',
  printerMissing: 'Windows does not know this printer any more',
  printerBusy: 'The printer is busy',
  connectionLost: 'The connection was lost while printing',
  tooSlow: 'The printer took too long',
  windowsRefused: 'Windows could not print',
  interrupted: 'The app stopped while printing',
  tooOld: 'It waited too long, so it was not printed',
  totalDoesNotMatch: 'The items do not add up to the total, so it was not printed',
};

export const problemText = (problem: string): string => problems[problem] ?? 'This paper could not be made';

const papers: Readonly<Record<PaperView['document'], string>> = {
  receipt: 'Receipt',
  kitchen_ticket: 'Kitchen ticket',
  shift_report: 'Shift report',
  test_page: 'Test page',
  drawer: 'Cash drawer',
};

export function paperName({ document, orderNumber, copyNumber }: PaperView): string {
  const name = orderNumber === null ? papers[document] : `${papers[document]}, ${orderNumber}`;
  return copyNumber > 1 ? `${name}, copy ${copyNumber}` : name;
}

/** Uses the exact words of UI-14. "Printed" is only said when the printer or a person has confirmed it. */
export function paperState({ state, problem, settledAt }: PaperView, printer: CounterStatus['printer']): string {
  if (state === 'confirmed') return 'Printed';
  if (state === 'sent') return 'Sent to printer';
  if (settledAt !== null) return state === 'failed' ? 'Not printed' : 'Not known if it printed';
  // A waiting paper stands behind the one that met the problem.
  const present = problem ?? printer.problem;
  if (present !== null) return `Check printer. ${problemText(present)}`;
  return state === 'failed' || state === 'unknown' ? 'Check printer' : 'Waiting to print';
}

export const mustCheckPrinter = ({ isChosen, problem, toCheck }: CounterStatus['printer']): boolean =>
  toCheck > 0 || (isChosen && problem !== null);

export function printerState({ isChosen, problem, waiting }: CounterStatus['printer']): string {
  if (!isChosen) return 'Not set up yet';
  if (problem !== null) return `Check printer. ${problemText(problem)}`;
  return waiting > 0 ? 'Printing' : 'Set up';
}
