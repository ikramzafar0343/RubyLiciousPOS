import { RuleError } from '../ruleError.ts';

/** No I, L, O or U, so a code read aloud or from a screen is not mistyped. */
const letters = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const codeLength = 10;
export const setupCodeMinutes = 10;

/** 50 random bits. It works once and only for ten minutes. */
export function createSetupCode(): string {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(codeLength));
  return Array.from(bytes, (byte) => letters[byte % letters.length]).join('');
}

/** For people: `7K2MD-XQ4TB`. */
export const formatSetupCode = (code: string): string => `${code.slice(0, 5)}-${code.slice(5)}`;

/** Accepts what a person types: small letters, spaces, a dash, and O or I in place of 0 or 1. */
export function readSetupCode(typed: string): string {
  const code = typed.toUpperCase().replace(/[\s-]/g, '').replaceAll('O', '0').replace(/[IL]/g, '1');
  if (!new RegExp(`^[${letters}]{${codeLength}}$`).test(code)) {
    throw new RuleError('setupCodeMistyped', 'The setup code has 10 letters and numbers');
  }
  return code;
}
