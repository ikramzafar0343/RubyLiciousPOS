import type { StaffRole } from '../permissions/permissions.ts';
import { RuleError } from '../ruleError.ts';

/** SEC-09: a manager can refund and change staff, so a manager's PIN is longer. */
export const pinLengths: Readonly<Record<StaffRole, number>> = { cashier: 4, manager: 6 };
const steps = '01234567890';

/** Refuses PINs that anyone would try first: one repeated digit, or digits that count up or down. */
export function checkNewPin(pin: string, role: StaffRole): void {
  if (!/^[0-9]+$/.test(pin) || pin.length !== pinLengths[role]) {
    throw new RuleError('pinLengthWrong', `A ${role}'s PIN must have ${pinLengths[role]} digits`);
  }
  const backwards = Array.from(pin).reverse().join('');
  if (/^(.)\1+$/.test(pin) || steps.includes(pin) || steps.includes(backwards)) {
    throw new RuleError('pinTooEasy', 'This PIN is too easy to guess');
  }
}

const lockSeconds = [30, 60, 300, 900] as const;
const allowedMistakes = 4;

/** How long a person must wait after this many wrong PINs in a row. The fifth and each later one locks longer. */
export function pinLockSeconds(wrongPins: number): number {
  const lock = wrongPins - allowedMistakes - 1;
  return lock < 0 ? 0 : (lockSeconds[Math.min(lock, lockSeconds.length - 1)] ?? 0);
}
