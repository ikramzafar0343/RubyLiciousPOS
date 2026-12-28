import type { EntryResult, SyncEntry } from '@ruby/contracts';
import type { OutboxRecord } from '../connection/records.ts';
import { withoutFields, type Transaction } from '../connection/transaction.ts';
import { putOrder } from './orders.ts';

/** The cloud kept this entry for a person and takes no more work for its record. */
const isRefused = ({ needsReview, reviewReason }: OutboxRecord): boolean =>
  needsReview && reviewReason !== 'changedElsewhere';

/** Saves the entry with the extra fields that its indexes need. */
async function putEntry(tables: Transaction, record: OutboxRecord): Promise<void> {
  const indexed = {
    ...withoutFields(record, ['waiting', 'waitingRecord', 'refusedRecord', 'unseenRecord']),
    ...(record.confirmedAt === null ? { waiting: record.sequence, waitingRecord: record.recordId } : {}),
    ...(isRefused(record) ? { refusedRecord: record.recordId } : {}),
    ...(record.needsReview && record.lookedAt === null ? { unseenRecord: record.recordId } : {}),
  };
  await tables.put('outbox', indexed);
}

export const insertEntry = (tables: Transaction, entry: SyncEntry): Promise<void> =>
  putEntry(tables, {
    sequence: entry.sequence,
    mutationId: entry.mutationId,
    recordId: entry.recordId,
    entry,
    confirmedAt: null,
    reviewReason: null,
    needsReview: false,
    lookedAt: null,
  });

const entriesOf = (records: readonly OutboxRecord[]): SyncEntry[] => records.map(({ entry }) => entry);

/** The oldest entries that the cloud has not confirmed, in order. */
export const readWaitingEntries = async (tables: Transaction, limit: number): Promise<SyncEntry[]> =>
  entriesOf(await tables.find('outbox', 'waiting', null, limit));

export const readEntriesFrom = async (tables: Transaction, sequence: number, limit: number): Promise<SyncEntry[]> =>
  entriesOf(await tables.range('outbox', IDBKeyRange.lowerBound(sequence), limit));

export const countWaiting = (tables: Transaction): Promise<number> => tables.count('outbox', 'waiting');

/** True while an entry of this phone about this record has not reached the cloud (SYN-12). */
export const isWaiting = async (tables: Transaction, recordId: string): Promise<boolean> =>
  (await tables.count('outbox', 'waitingRecord', recordId)) > 0;

export const isRefusedByCloud = async (tables: Transaction, recordId: string): Promise<boolean> =>
  (await tables.count('outbox', 'refusedRecord', recordId)) > 0;

export async function confirmEntry(tables: Transaction, result: EntryResult, confirmedAt: string): Promise<void> {
  const [saved] = await tables.find('outbox', 'mutationId', result.mutationId);
  if (!saved) return;
  const needsReview = result.outcome === 'needsReview';
  const { reviewReason } = result;
  await putEntry(tables, { ...saved, confirmedAt: saved.confirmedAt ?? confirmedAt, needsReview, reviewReason });
  // An order that a person must look at is never hidden.
  const order = needsReview ? await tables.get('orders', saved.recordId) : undefined;
  if (order?.isHidden) await putOrder(tables, { ...order, isHidden: false });
}

export async function markLookedAt(tables: Transaction, recordId: string, lookedAt: string): Promise<void> {
  for (const record of await tables.find('outbox', 'unseenRecord', recordId)) {
    await putEntry(tables, { ...record, lookedAt });
  }
}
