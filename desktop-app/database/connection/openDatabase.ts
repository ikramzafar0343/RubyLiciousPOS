import SqliteDriver from 'better-sqlite3';
import { prepareDatabase } from './prepareDatabase.ts';

/** Opens the counter database, or creates it, and makes sure it is safe to sell on. */
export function openDatabase(path: string): SqliteDriver.Database {
  const database = new SqliteDriver(path);
  try {
    prepareDatabase(database);
    return database;
  } catch (error) {
    database.close();
    throw error;
  }
}
