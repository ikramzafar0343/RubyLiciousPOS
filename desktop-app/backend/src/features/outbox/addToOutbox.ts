import { createUuidV7, RuleError } from '@ruby/business-rules';
import {
  payloadSchemas,
  syncEntrySchemaOf,
  syncSchemaVersion,
  type EntryKind,
  type EntryPayloads,
  type SyncEntry,
} from '@ruby/contracts';
import { insertSyncEntry, readDevice, takeSyncSequence, type SqliteDatabase } from '@ruby/desktop-database';
import { Ajv, type ValidateFunction } from 'ajv';

const ajv = new Ajv({ allowUnionTypes: true });
const checks = Object.fromEntries(
  (Object.keys(payloadSchemas) as EntryKind[]).map((kind) => [kind, ajv.compile(syncEntrySchemaOf(kind))]),
) as Record<EntryKind, ValidateFunction>;

export interface NewFact<Kind extends EntryKind> {
  readonly kind: Kind;
  readonly recordId: string;
  readonly staffId: string;
  readonly payload: EntryPayloads[Kind];
}

/**
 * Saves one fact for the cloud. Call it inside the transaction of the change itself, so both are saved or none
 * (SYN-01). A saved entry can never be changed, so one that the cloud would refuse is refused here first.
 */
export function addToOutbox<Kind extends EntryKind>(database: SqliteDatabase, fact: NewFact<Kind>, now: Date): void {
  const entry = {
    ...fact,
    mutationId: createUuidV7(now),
    deviceId: readDevice(database).deviceId,
    sequence: takeSyncSequence(database),
    schemaVersion: syncSchemaVersion,
    occurredAt: now.toISOString(),
  };
  const check = checks[fact.kind];
  if (!check(entry)) {
    // The field only, never its value.
    const field = check.errors?.[0]?.instancePath ?? '';
    throw new RuleError('orderDetailsInvalid', `This cannot be saved: ${field} is not valid`);
  }
  insertSyncEntry(database, entry as unknown as SyncEntry);
}

export const approvalFor = (
  approvalId: string | null,
  manager: { readonly staffId: string } | null,
): EntryPayloads['orderChanged']['approval'] =>
  approvalId === null || manager === null ? null : { approvalId, approvedBy: manager.staffId };
