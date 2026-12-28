import { syncSchemaVersion } from '@ruby/contracts';

const supportedOlderVersions = 2;

/** The cloud understands its own version of the sync format and the two before it (SYN-17). */
export function checkVersion(version: number, current: number = syncSchemaVersion): 'supported' | 'tooOld' | 'tooNew' {
  if (version > current) return 'tooNew';
  return version < current - supportedOlderVersions ? 'tooOld' : 'supported';
}
