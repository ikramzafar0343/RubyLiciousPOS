import type { EntryOutcome, EntryResult, ReceivedEntry } from '@ruby/contracts';

export interface FingerprintedEntry {
  readonly entry: ReceivedEntry;
  /** SHA-256 of the whole entry, as hex. */
  readonly fingerprint: string;
}

export interface Receipt {
  readonly mutationId: string;
  readonly deviceId: string;
  readonly fingerprint: string;
  readonly outcome: EntryOutcome;
  readonly reviewReason: string | null;
}

export type BatchPlan =
  | {
      readonly kind: 'accepted';
      readonly repeated: readonly EntryResult[];
      readonly fresh: readonly FingerprintedEntry[];
    }
  | { readonly kind: 'refused'; readonly code: BatchRefusal; readonly expectedSequence?: number };

export type BatchRefusal = 'entriesOutOfOrder' | 'mutationReused' | 'sequenceReused' | 'sequenceGap';

/**
 * Splits a batch into entries the cloud already has and new ones. The whole batch is refused, and nothing
 * is saved, if an ID or number is used again for something else or if an earlier entry is missing.
 */
export function planBatch(
  batch: readonly FingerprintedEntry[],
  deviceId: string,
  lastSequence: number,
  receipts: ReadonlyMap<string, Receipt>,
): BatchPlan {
  const repeated: EntryResult[] = [];
  const fresh: FingerprintedEntry[] = [];
  const first = batch[0]?.entry.sequence ?? 0;
  if (batch.some(({ entry }, index) => entry.sequence !== first + index)) {
    return { kind: 'refused', code: 'entriesOutOfOrder' };
  }
  if (new Set(batch.map(({ entry }) => entry.mutationId)).size !== batch.length) {
    return { kind: 'refused', code: 'mutationReused' };
  }

  for (const item of batch) {
    const { mutationId, sequence } = item.entry;
    const receipt = receipts.get(mutationId);
    if (receipt && (receipt.deviceId !== deviceId || receipt.fingerprint !== item.fingerprint)) {
      return { kind: 'refused', code: 'mutationReused' };
    }
    if (receipt) {
      repeated.push({ mutationId, sequence, outcome: receipt.outcome, reviewReason: receipt.reviewReason });
    } else if (sequence <= lastSequence) {
      return { kind: 'refused', code: 'sequenceReused' };
    } else {
      fresh.push(item);
    }
  }
  const [next] = fresh;
  if (next && next.entry.sequence !== lastSequence + 1) {
    return { kind: 'refused', code: 'sequenceGap', expectedSequence: lastSequence + 1 };
  }
  return { kind: 'accepted', repeated, fresh };
}
