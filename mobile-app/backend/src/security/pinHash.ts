import { phonePinHashSettings, type SavedPin } from '@ruby/contracts';

const toBytes = (hex: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(hex.match(/../g) ?? [], (pair) => Number.parseInt(pair, 16));

const toHex = (bytes: Uint8Array): string => Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');

/** Slow on purpose (SEC-07). The browser does it outside the thread that draws the screen. */
async function runPbkdf2(pin: string, salt: Uint8Array<ArrayBuffer>): Promise<Uint8Array> {
  const { rounds, hashBytes } = phonePinHashSettings;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const settings = { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: rounds };
  return new Uint8Array(await crypto.subtle.deriveBits(settings, key, hashBytes * 8));
}

export async function hashNewPin(pin: string): Promise<SavedPin> {
  const salt = crypto.getRandomValues(new Uint8Array(phonePinHashSettings.saltBytes));
  return { salt: toHex(salt), hash: toHex(await runPbkdf2(pin, salt)) };
}

export async function isPinRight(pin: string, saved: SavedPin): Promise<boolean> {
  const hash = await runPbkdf2(pin, toBytes(saved.salt));
  const wanted = toBytes(saved.hash);
  // Compares every byte, so the time says nothing about where the first difference is.
  return hash.reduce((difference, byte, index) => difference | (byte ^ (wanted[index] ?? 256)), 0) === 0;
}
