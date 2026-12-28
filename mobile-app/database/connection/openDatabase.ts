import { migrations } from '../migrations/migrations.ts';

export const databaseName = 'ruby-licious-pos';

/** Another copy of the app holds an older version of the database open. Closing it helps. */
export class DatabaseBlocked extends Error {
  constructor() {
    super('Close every other window of this app and try again');
    this.name = 'DatabaseBlocked';
  }
}

/**
 * Opens the phone's database and brings it to this version of the app. Each step only adds, so the previous
 * version of the app could still read what is there (PWA-06). `onClosed` runs when a newer app takes over, or
 * when the browser closed the database: from then on nothing can be saved here (PWA-14).
 */
export function openDatabase(
  { factory = indexedDB, name = databaseName }: { readonly factory?: IDBFactory; readonly name?: string } = {},
  onClosed: () => void = () => undefined,
): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = factory.open(name, migrations.length);
    request.onupgradeneeded = ({ oldVersion }) => {
      const { result: database, transaction } = request;
      if (transaction) for (const migrate of migrations.slice(oldVersion)) migrate(database, transaction);
    };
    request.onblocked = () => reject(new DatabaseBlocked());
    request.onerror = () => reject(request.error ?? new Error('The phone storage could not be opened'));
    request.onsuccess = () => {
      const database = request.result;
      database.onversionchange = () => {
        database.close();
        onClosed();
      };
      database.onclose = onClosed;
      resolve(database);
    };
  });
}
