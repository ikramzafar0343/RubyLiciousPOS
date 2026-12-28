import { DatabaseError } from './databaseError.ts';
import type { SqliteDatabase } from './sqliteDatabase.ts';

/** Saves everything in `work`, or nothing. It returns only after the commit has finished. */
export function inTransaction<Result>(database: SqliteDatabase, work: () => Result): Result {
  database.exec('BEGIN IMMEDIATE');
  try {
    const result = work();
    if (result instanceof Promise) {
      throw new DatabaseError('transactionNotSynchronous', 'A transaction cannot wait for other work');
    }
    database.exec('COMMIT');
    return result;
  } catch (error) {
    rollBack(database, error);
    throw error;
  }
}

function rollBack(database: SqliteDatabase, cause: unknown): void {
  try {
    database.exec('ROLLBACK');
  } catch (rollbackError) {
    // SQLite may already have rolled back by itself, for example when the disk is full.
    const message = rollbackError instanceof Error ? rollbackError.message : '';
    if (!message.includes('no transaction is active')) {
      throw new AggregateError([cause, rollbackError], 'Saving failed and could not be undone', {
        cause: rollbackError,
      });
    }
  }
}
