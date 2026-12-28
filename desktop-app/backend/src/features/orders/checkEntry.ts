import { RuleError } from '@ruby/business-rules';
import { syncEntrySchema, type SyncEntry } from '@ruby/contracts';
import { Ajv } from 'ajv';

const isSyncEntry = new Ajv({ allowUnionTypes: true }).compile<SyncEntry>(syncEntrySchema);

/**
 * A saved entry can never be changed, so one that the cloud would refuse must not be saved at all.
 * The message names the field only, never its value.
 */
export function checkEntry(entry: SyncEntry): void {
  if (isSyncEntry(entry)) return;
  const [problem] = isSyncEntry.errors ?? [];
  throw new RuleError('orderDetailsInvalid', `The order cannot be saved: ${problem?.instancePath ?? ''} is not valid`);
}
