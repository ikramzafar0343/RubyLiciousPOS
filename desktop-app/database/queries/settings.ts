import type { SqliteDatabase } from '../connection/sqliteDatabase.ts';

export interface ReceiptWords {
  readonly name: string;
  readonly tagline: string;
  readonly address: string;
  readonly phone: string;
  readonly instagram: string;
  readonly message: string;
}

export type PrinterConnection = 'usb' | 'network' | 'bluetooth';

export interface PrinterChoices {
  readonly connection: PrinterConnection;
  /** The printer's name in Windows, for USB and Bluetooth. */
  readonly printerName: string | null;
  /** The private address of a network printer. */
  readonly address: string | null;
  /** Letters in one line. */
  readonly columns: 42 | 48;
  readonly printsReceipt: boolean;
  readonly printsKitchenTicket: boolean;
  readonly printsShiftReport: boolean;
  readonly opensDrawer: boolean;
}

/** Before a printer is chosen no paper is made, so nothing old comes out on the day the printer arrives. */
export const isPrinterChosen = ({ connection, printerName, address }: PrinterChoices): boolean =>
  (connection === 'network' ? address : printerName) !== null;

export function readReceiptWords(database: SqliteDatabase): ReceiptWords {
  return database
    .prepare(
      `SELECT receipt_name AS name, receipt_tagline AS tagline, receipt_address AS address, receipt_phone AS phone,
              receipt_instagram AS instagram, receipt_message AS message FROM counter_settings`,
    )
    .get() as ReceiptWords;
}

export function saveReceiptWords(database: SqliteDatabase, words: ReceiptWords): void {
  database
    .prepare(
      `UPDATE counter_settings SET receipt_name = ?, receipt_tagline = ?, receipt_address = ?, receipt_phone = ?, receipt_instagram = ?,
         receipt_message = ?`,
    )
    .run(words.name, words.tagline, words.address, words.phone, words.instagram, words.message);
}

type Flag = 'printsReceipt' | 'printsKitchenTicket' | 'printsShiftReport' | 'opensDrawer';

export function readPrinterChoices(database: SqliteDatabase): PrinterChoices {
  const row = database
    .prepare(
      `SELECT printer_connection AS connection, printer_name AS printerName, printer_address AS address,
              printer_columns AS columns, prints_receipt AS printsReceipt,
              prints_kitchen_ticket AS printsKitchenTicket, prints_shift_report AS printsShiftReport,
              opens_drawer AS opensDrawer FROM counter_settings`,
    )
    .get() as Omit<PrinterChoices, Flag> & Readonly<Record<Flag, number>>;
  return {
    ...row,
    printsReceipt: row.printsReceipt === 1,
    printsKitchenTicket: row.printsKitchenTicket === 1,
    printsShiftReport: row.printsShiftReport === 1,
    opensDrawer: row.opensDrawer === 1,
  };
}

export function savePrinterChoices(database: SqliteDatabase, choices: PrinterChoices): void {
  const flag = (isOn: boolean): number => (isOn ? 1 : 0);
  database
    .prepare(
      `UPDATE counter_settings SET printer_connection = ?, printer_name = ?, printer_address = ?, printer_columns = ?,
         prints_receipt = ?, prints_kitchen_ticket = ?, prints_shift_report = ?, opens_drawer = ?`,
    )
    .run(
      choices.connection,
      choices.printerName,
      choices.address,
      choices.columns,
      flag(choices.printsReceipt),
      flag(choices.printsKitchenTicket),
      flag(choices.printsShiftReport),
      flag(choices.opensDrawer),
    );
}

export function readCloudAddress(database: SqliteDatabase): string | null {
  const row = database.prepare('SELECT cloud_address AS address FROM counter_settings').get();
  return (row as { address: string | null }).address;
}

export function saveCloudAddress(database: SqliteDatabase, address: string): void {
  database.prepare('UPDATE counter_settings SET cloud_address = ?').run(address);
}

/** The cart as the screen saved it. The app checks its shape before it is used. */
export function readUnfinishedCart(database: SqliteDatabase): unknown {
  const row = database.prepare('SELECT cart FROM unfinished_cart').get() as { cart: string } | undefined;
  return row ? JSON.parse(row.cart) : null;
}

export function saveUnfinishedCart(database: SqliteDatabase, cart: unknown): void {
  if (cart === null) {
    database.prepare('DELETE FROM unfinished_cart').run();
    return;
  }
  database
    .prepare(
      `INSERT INTO unfinished_cart (only_row, cart) VALUES (1, ?)
       ON CONFLICT (only_row) DO UPDATE SET cart = excluded.cart`,
    )
    .run(JSON.stringify(cart));
}
