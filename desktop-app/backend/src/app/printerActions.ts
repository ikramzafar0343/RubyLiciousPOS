import { RuleError } from '@ruby/business-rules';
import {
  inTransaction,
  isPrinterChosen,
  readPapersOfOrder,
  readPapersToCheck,
  savePrinterChoices,
  type PrinterChoices,
} from '@ruby/desktop-database';
import type { ActionName } from '../bridge/index.ts';
import { readPrinterAddress } from '../features/printing/privateAddress.ts';
import { printOrderPaper, queueTestPage, settlePaper } from '../features/printing/queuePapers.ts';
import { logActivity } from '../features/staff/approval.ts';
import { requirePermission, type Handler } from './handler.ts';

type PrinterAction =
  | 'savePrinterChoices'
  | 'listPrinters'
  | 'printTestPage'
  | 'printPaper'
  | 'readPapers'
  | 'readPapersToCheck'
  | 'settlePaper';

const mostToCheck = 20;

export const printerActions: { readonly [Name in Extract<ActionName, PrinterAction>]: Handler<Name> } = {
  savePrinterChoices: (app, choices) => {
    const staff = requirePermission(app, 'manageSettings');
    if (choices.address !== null) readPrinterAddress(choices.address);
    inTransaction(app.database, () => {
      savePrinterChoices(app.database, choices);
      logActivity(app.database, staff, 'printerChanged', staff.staffId, describe(choices), app.now());
    });
    app.wakePrinter();
  },
  listPrinters: (app) => {
    requirePermission(app, 'manageSettings');
    return app.listPrinters();
  },
  printTestPage: (app) => {
    requirePermission(app, 'manageSettings');
    queueTestPage(app.database, app.now());
    app.wakePrinter();
  },
  printPaper: (app, input) => {
    printOrderPaper(app.database, input, requirePermission(app, 'reprint'), app.now());
    app.wakePrinter();
  },
  readPapers: (app, { orderId }) => {
    app.session.requireStaff();
    return readPapersOfOrder(app.database, orderId);
  },
  readPapersToCheck: (app) => {
    app.session.requireStaff();
    return readPapersToCheck(app.database, mostToCheck);
  },
  settlePaper: (app, input) => {
    settlePaper(app.database, input, requirePermission(app, 'reprint'), app.now());
    app.wakePrinter();
  },
};

function describe(choices: PrinterChoices): string {
  if (!isPrinterChosen(choices)) return choices.connection;
  const place = choices.connection === 'network' ? choices.address : choices.printerName;
  if (place === null) throw new RuleError('printerNotSetUp', 'Choose a printer first');
  return `${choices.connection}, ${place}`;
}
