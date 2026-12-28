import { RuleError } from '../ruleError.ts';

export const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export function isUuid(value: string): boolean {
  return uuidPattern.test(value);
}

/** RFC 9562 version 7: 48 bits of time, then random bits. Works offline on any device. */
export function createUuidV7(now: Date, random: Uint8Array = randomBytes()): string {
  const milliseconds = now.getTime();
  if (!Number.isSafeInteger(milliseconds) || milliseconds < 0 || milliseconds >= 2 ** 48) {
    throw new RuleError('timeInvalid', 'The device time cannot be used to create an ID');
  }
  if (random.length !== 10) throw new RuleError('randomInvalid', 'An ID needs 10 random bytes');

  const timePart = milliseconds.toString(16).padStart(12, '0');
  const bytes = Uint8Array.from(random);
  bytes[0] = ((bytes[0] as number) & 0x0f) | 0x70;
  bytes[2] = ((bytes[2] as number) & 0x3f) | 0x80;
  const randomPart = [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  return [
    timePart.slice(0, 8),
    timePart.slice(8),
    randomPart.slice(0, 4),
    randomPart.slice(4, 8),
    randomPart.slice(8),
  ].join('-');
}

function randomBytes(): Uint8Array {
  return globalThis.crypto.getRandomValues(new Uint8Array(10));
}
