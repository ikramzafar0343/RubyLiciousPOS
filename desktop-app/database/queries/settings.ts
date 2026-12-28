import type { SqliteDatabase } from '../connection/sqliteDatabase.ts';

export interface ReceiptWords {
  readonly name: string;
  readonly tagline: string;
  readonly phone: string;
  readonly instagram: string;
  readonly message: string;
}

export type PrinterConnection = 'usb' | 'network' | 'bluetooth';

export interface PrinterChoices {
  readonly connection: PrinterConnection;
  readonly printsReceipt: boolean;
  readonly printsKitchenTicket: boolean;
}

export function readReceiptWords(database: SqliteDatabase): ReceiptWords {
  return database
    .prepare(
      `SELECT receipt_name AS name, receipt_tagline AS tagline, receipt_phone AS phone,
              receipt_instagram AS instagram, receipt_message AS message FROM counter_settings`,
    )
    .get() as ReceiptWords;
}

export function saveReceiptWords(database: SqliteDatabase, words: ReceiptWords): void {
  database
    .prepare(
      `UPDATE counter_settings SET receipt_name = ?, receipt_tagline = ?, receipt_phone = ?, receipt_instagram = ?,
         receipt_message = ?`,
    )
    .run(words.name, words.tagline, words.phone, words.instagram, words.message);
}

export function readPrinterChoices(database: SqliteDatabase): PrinterChoices {
  const row = database
    .prepare(
      `SELECT printer_connection AS connection, prints_receipt AS printsReceipt,
              prints_kitchen_ticket AS printsKitchenTicket FROM counter_settings`,
    )
    .get() as { connection: PrinterConnection; printsReceipt: number; printsKitchenTicket: number };
  return {
    connection: row.connection,
    printsReceipt: row.printsReceipt === 1,
    printsKitchenTicket: row.printsKitchenTicket === 1,
  };
}

export function savePrinterChoices(database: SqliteDatabase, choices: PrinterChoices): void {
  database
    .prepare('UPDATE counter_settings SET printer_connection = ?, prints_receipt = ?, prints_kitchen_ticket = ?')
    .run(choices.connection, choices.printsReceipt ? 1 : 0, choices.printsKitchenTicket ? 1 : 0);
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
