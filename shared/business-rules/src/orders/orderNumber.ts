import { RuleError } from '../ruleError.ts';

/** The number staff and customers see, such as D1-045. It is a label, never a key. */
export function formatOrderNumber(series: string, dailyNumber: number): string {
  if (!/^[A-Z][1-9]\d{0,2}$/.test(series)) {
    throw new RuleError('numberSeriesInvalid', 'A number series looks like D1 or M1');
  }
  if (!Number.isSafeInteger(dailyNumber) || dailyNumber < 1) {
    throw new RuleError('orderNumberInvalid', 'An order number starts at 1');
  }
  return `${series}-${dailyNumber.toString().padStart(3, '0')}`;
}
