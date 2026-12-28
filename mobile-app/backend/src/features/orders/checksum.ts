import { canonicalJson } from '@ruby/contracts';

/**
 * The same request always gives the same checksum, whatever order its fields arrive in. Work it out before the
 * transaction starts: waiting for it inside would end the transaction (PWA-09).
 */
export async function checksumOf(request: unknown): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonicalJson(request)));
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('');
}
