import type {
  ActivityRecord,
  ApprovalRecord,
  MenuRecord,
  OrderChangeRecord,
  OrderRecord,
  OutboxRecord,
  PictureRecord,
  PrintRecord,
  Settings,
  ShiftRecord,
  StaffRecord,
  StockItemRecord,
  StockMovementRecord,
} from './records.ts';

/** Every table of the phone and what is in it. */
export interface Tables {
  readonly orders: OrderRecord;
  readonly orderChanges: OrderChangeRecord;
  readonly outbox: OutboxRecord;
  readonly shifts: ShiftRecord;
  readonly staff: StaffRecord;
  readonly menuItems: MenuRecord;
  readonly pictures: PictureRecord;
  readonly activity: ActivityRecord;
  readonly approvals: ApprovalRecord;
  readonly prints: PrintRecord;
  readonly stockItems: StockItemRecord;
  readonly stockMovements: StockMovementRecord;
  readonly settings: unknown;
}
export type TableName = keyof Tables;
export const tableNames: readonly TableName[] = [
  'orders',
  'orderChanges',
  'outbox',
  'shifts',
  'staff',
  'menuItems',
  'pictures',
  'activity',
  'approvals',
  'prints',
  'stockItems',
  'stockMovements',
  'settings',
];

const answerOf = <Value>(request: IDBRequest<Value>): Promise<Value> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(errorOf(request.error));
  });

const errorOf = (error: DOMException | null): Error => error ?? new Error('The phone storage did not answer');

/** Everything that can be done inside one transaction. Each function waits for the database and nothing else. */
export class Transaction {
  private readonly transaction: IDBTransaction;

  constructor(transaction: IDBTransaction) {
    this.transaction = transaction;
  }

  get<Name extends TableName>(name: Name, key: IDBValidKey): Promise<Tables[Name] | undefined> {
    return answerOf(this.transaction.objectStore(name).get(key) as IDBRequest<Tables[Name] | undefined>);
  }

  all<Name extends TableName>(name: Name, limit?: number): Promise<Array<Tables[Name]>> {
    return answerOf(this.transaction.objectStore(name).getAll(null, limit) as IDBRequest<Array<Tables[Name]>>);
  }

  /** In the order of the index. */
  find<Name extends TableName>(
    name: Name,
    index: string,
    query: IDBValidKey | IDBKeyRange | null,
    limit?: number,
  ): Promise<Array<Tables[Name]>> {
    const source = this.transaction.objectStore(name).index(index);
    return answerOf(source.getAll(query, limit) as IDBRequest<Array<Tables[Name]>>);
  }

  /** From the end of the index, until `limit` records were found. */
  findLast<Name extends TableName>(
    name: Name,
    index: string,
    query: IDBKeyRange | null,
    limit: number,
  ): Promise<Array<Tables[Name]>> {
    const request = this.transaction.objectStore(name).index(index).openCursor(query, 'prev');
    const found: Array<Tables[Name]> = [];
    return new Promise((resolve, reject) => {
      request.onsuccess = () => {
        const cursor = request.result;
        if (cursor) found.push(cursor.value as Tables[Name]);
        if (cursor && found.length < limit) cursor.continue();
        else resolve(found);
      };
      request.onerror = () => reject(errorOf(request.error));
    });
  }

  range<Name extends TableName>(name: Name, query: IDBKeyRange, limit?: number): Promise<Array<Tables[Name]>> {
    return answerOf(this.transaction.objectStore(name).getAll(query, limit) as IDBRequest<Array<Tables[Name]>>);
  }

  count(name: TableName, index: string, query?: IDBValidKey | IDBKeyRange): Promise<number> {
    return answerOf(this.transaction.objectStore(name).index(index).count(query));
  }

  /** The highest key, or undefined in an empty table. */
  async lastKey(name: TableName): Promise<IDBValidKey | undefined> {
    const cursor = await answerOf(this.transaction.objectStore(name).openKeyCursor(null, 'prev'));
    return cursor?.key;
  }

  async put<Name extends TableName>(name: Name, value: Tables[Name], key?: IDBValidKey): Promise<void> {
    await answerOf(this.transaction.objectStore(name).put(value, key));
  }

  /** Fails, and with it the whole transaction, when the key is already used. */
  async add<Name extends TableName>(name: Name, value: Tables[Name]): Promise<void> {
    await answerOf(this.transaction.objectStore(name).add(value));
  }

  async remove(name: TableName, key: IDBValidKey): Promise<void> {
    await answerOf(this.transaction.objectStore(name).delete(key));
  }

  async setting<Name extends keyof Settings>(name: Name): Promise<Settings[Name] | undefined> {
    return (await this.get('settings', name)) as Settings[Name] | undefined;
  }

  saveSetting<Name extends keyof Settings>(name: Name, value: Settings[Name]): Promise<void> {
    return this.put('settings', value, name);
  }
}

/** Reads from one moment in time, so a list and its counts always belong together. */
export const read = <Result>(database: IDBDatabase, work: (tables: Transaction) => Promise<Result>): Promise<Result> =>
  run(database.transaction(tableNames, 'readonly'), work);

/**
 * Saves everything in `work`, or nothing. It answers only after the browser has said that the data is on the
 * phone's storage (PWA-07, PWA-08). `work` may wait only for the database: any other wait would end the
 * transaction early (PWA-09).
 */
export const write = <Result>(database: IDBDatabase, work: (tables: Transaction) => Promise<Result>): Promise<Result> =>
  run(database.transaction(tableNames, 'readwrite', { durability: 'strict' }), work);

function run<Result>(transaction: IDBTransaction, work: (tables: Transaction) => Promise<Result>): Promise<Result> {
  return new Promise((resolve, reject) => {
    let outcome: { readonly result: Result } | null = null;
    let failure: Error | null = null;
    transaction.oncomplete = () => {
      if (outcome) resolve(outcome.result);
      else reject(new Error('A transaction waited for something outside the database'));
    };
    transaction.onabort = () => reject(failure ?? errorOf(transaction.error));
    work(new Transaction(transaction)).then(
      (result) => {
        outcome = { result };
        // Saves at once instead of waiting until the browser sees that nothing more comes.
        end(() => transaction.commit());
      },
      (error: unknown) => {
        failure = error instanceof Error ? error : new Error('Saving failed');
        end(() => transaction.abort());
      },
    );
  });
}

function end(finish: () => void): void {
  try {
    finish();
  } catch {
    // The browser had already ended it, for example because the storage is full. `onabort` or `oncomplete` tells.
  }
}

/** A saved record may still carry the extra fields of its indexes. They are always worked out again. */
export function withoutFields<Value extends object>(record: Value, names: readonly string[]): Value {
  return Object.fromEntries(Object.entries(record).filter(([name]) => !names.includes(name))) as Value;
}
