import { RuleError } from '../ruleError.ts';

/** Stock is counted in whole thousandths, so 1.5 kg is 1500. */
export const stockUnit = 1_000;
export const maximumStockAmount = 1_000_000 * stockUnit;
export type StockLevel = 'out' | 'low' | 'enough';

export function stockLevel(amount: number, reorderBelow: number): StockLevel {
  if (amount <= 0) return 'out';
  return amount < reorderBelow ? 'low' : 'enough';
}

/** 1500 is shown as 1.5 and 24000 as 24. */
export function formatStockAmount(amount: number): string {
  const whole = Math.trunc(Math.abs(amount) / stockUnit)
    .toString()
    .replace(/\B(?=(\d{3})+$)/g, ',');
  const part = (Math.abs(amount) % stockUnit).toString().padStart(3, '0').replace(/0+$/, '');
  return `${amount < 0 ? '-' : ''}${whole}${part === '' ? '' : `.${part}`}`;
}

/** Reads what a person types, such as 12 or 1.5. An empty field is zero. */
export function readStockAmount(typed: string): number {
  const match = /^(\d{0,7})(?:\.(\d{0,3}))?$/.exec(typed.trim());
  if (!match) throw new RuleError('stockAmountInvalid', 'Enter a number such as 12 or 1.5');
  const amount = Number(match[1] === '' ? 0 : match[1]) * stockUnit + Number((match[2] ?? '').padEnd(3, '0'));
  if (amount > maximumStockAmount) throw new RuleError('stockAmountInvalid', 'This amount is too large');
  return amount;
}
