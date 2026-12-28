import { createUuidV7, RuleError } from '@ruby/business-rules';
import {
  syncEntrySchemaOf,
  syncSchemaVersion,
  type EntryKind,
  type EntryPayloads,
  type SyncEntry,
} from '@ruby/contracts';
import { insertEntry, readDevice, takeSequence, type Transaction } from '@ruby/mobile-database';
import { Check } from 'typebox/value';

export interface NewFact<Kind extends EntryKind> {
  readonly kind: Kind;
  readonly recordId: string;
  readonly staffId: string;
  readonly payload: EntryPayloads[Kind];
}

/**
 * Saves one fact for the cloud, in the same transaction as the change itself, so both are saved or none
 * (SYN-01). A saved entry can never be changed, so one that the cloud would refuse is refused here first.
 */
export async function addToOutbox<Kind extends EntryKind>(
  tables: Transaction,
  fact: NewFact<Kind>,
  now: Date,
): Promise<void> {
  const entry = {
    ...fact,
    mutationId: createUuidV7(now),
    deviceId: (await readDevice(tables)).deviceId,
    sequence: await takeSequence(tables),
    schemaVersion: syncSchemaVersion,
    occurredAt: now.toISOString(),
  };
  if (!Check(syncEntrySchemaOf(fact.kind), entry)) {
    throw new RuleError('orderDetailsInvalid', 'This cannot be saved: some details are not valid');
  }
  await insertEntry(tables, entry as unknown as SyncEntry);
}

export const approvalFor = (
  approvalId: string | null,
  manager: { readonly staffId: string } | null,
): EntryPayloads['orderChanged']['approval'] =>
  approvalId === null || manager === null ? null : { approvalId, approvedBy: manager.staffId };
