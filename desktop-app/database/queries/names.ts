import type { SqliteDatabase } from '../connection/sqliteDatabase.ts';

const idColumns = { menu_items: 'menu_item_id', stock_items: 'stock_item_id' } as const;

/** Names on the menu and in the stock list are used once, whatever the capital letters. */
export function isNameUsed(
  database: SqliteDatabase,
  table: keyof typeof idColumns,
  name: string,
  exceptId: string,
): boolean {
  return (
    database
      .prepare(`SELECT 1 FROM ${table} WHERE is_removed = 0 AND name = ? COLLATE NOCASE AND ${idColumns[table]} <> ?`)
      .get(name, exceptId) !== undefined
  );
}
