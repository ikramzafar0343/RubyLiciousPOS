import type { BrowserWindow } from 'electron';
import type { PrinterChoices } from '@ruby/desktop-database';
import type { PrintingParts } from '../app/counterApp.ts';
import { lanPrinter } from '../features/printing/lanPrinter.ts';
import { PrintDesk } from '../features/printing/printDesk.ts';
import type { Printer } from '../features/printing/printer.ts';
import { readPrinterAddress } from '../features/printing/privateAddress.ts';
import { windowsPrinter, type Spooler } from '../features/printing/windowsPrinter.ts';
import { loadWinspool } from '../features/printing/winspool.ts';
import { paperArtist } from './paperArtist.ts';

/** Everything that printing needs from Windows and Electron. */
export function printingParts(
  window: () => BrowserWindow | null,
  reportFault: (place: string, error: unknown) => void,
): PrintingParts {
  let spooler: Promise<Spooler> | null = null;
  const windowsService = (): Promise<Spooler> => (spooler ??= loadWinspool());
  return {
    listPrinters: async () => {
      const printers = (await window()?.webContents.getPrintersAsync()) ?? [];
      return printers.map(({ name }) => name).sort((one, other) => one.localeCompare(other));
    },
    startDesk: (database, now) =>
      new PrintDesk({
        database,
        now,
        reportFault,
        artist: paperArtist(reportFault),
        openPrinter: (choices) => openPrinter(choices, windowsService),
      }),
  };
}

function openPrinter(choices: PrinterChoices, windowsService: () => Promise<Spooler>): Printer {
  const { connection, address, printerName } = choices;
  if (connection === 'network') {
    // The address is checked again here, because only this place opens the connection (PRN-08).
    return address === null ? missingPrinter : lanPrinter(readPrinterAddress(address));
  }
  if (printerName === null) return missingPrinter;
  return {
    print: async (bytes) => {
      let service: Spooler;
      try {
        service = await windowsService();
      } catch {
        return { kind: 'notSent', problem: 'printerMissing' };
      }
      return windowsPrinter(service, printerName).print(bytes);
    },
  };
}

const missingPrinter: Printer = {
  print: () => Promise.resolve({ kind: 'notSent', problem: 'printerMissing' }),
};
