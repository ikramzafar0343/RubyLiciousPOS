import { createHash } from 'node:crypto';
import { canonicalJson } from '@ruby/contracts';

/** The same request always gives the same checksum, whatever order its fields arrive in. */
export const checksumOf = (request: unknown): string =>
  createHash('sha256').update(canonicalJson(request)).digest('hex');
