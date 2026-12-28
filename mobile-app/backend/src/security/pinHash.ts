import { phonePinHashSettings, type SavedPin } from '@ruby/contracts';

const toBytes = (hex: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(hex.match(/../g) ?? [], (pair) => Number.parseInt(pair, 16));

/** Slow on purpose (SEC-07). The browser does it outside the thread that draws the screen. */
export async function isPinRight(pin: string, saved: SavedPin): Promise<boolean> {
  const { rounds, hashBytes } = phonePinHashSettings;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const settings = { name: 'PBKDF2', hash: 'SHA-256', salt: toBytes(saved.salt), iterations: rounds };
  const hash = new Uint8Array(await crypto.subtle.deriveBits(settings, key, hashBytes * 8));
  const wanted = toBytes(saved.hash);
  // Compares every byte, so the time says nothing about where the first difference is.
  return hash.reduce((difference, byte, index) => difference | (byte ^ (wanted[index] ?? 256)), 0) === 0;
}
