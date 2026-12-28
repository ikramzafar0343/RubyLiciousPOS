import { RuleError } from '../ruleError.ts';

declare const paisaBrand: unique symbol;

/** Whole paisa. Rs 1 is 100. The brand stops plain numbers being used as money by mistake. */
export type Paisa = number & { readonly [paisaBrand]: true };

export function toPaisa(value: number): Paisa {
  if (!Number.isSafeInteger(value)) {
    throw new RuleError('moneyNotWholePaisa', `Money must be whole paisa, received ${value}`);
  }
  return value as Paisa;
}

export function rupees(value: number): Paisa {
  if (!Number.isSafeInteger(value)) {
    throw new RuleError('rupeesNotWhole', `Expected whole rupees, received ${value}`);
  }
  return toPaisa(value * 100);
}

export function addPaisa(...amounts: readonly Paisa[]): Paisa {
  return toPaisa(amounts.reduce((sum, amount) => sum + amount, 0));
}

/** 10,000 basis points is 100%. Exactly half a paisa rounds up. */
export function percentOfPaisa(amount: Paisa, basisPoints: number): Paisa {
  if (amount < 0) throw new RuleError('amountNegative', 'A percentage needs an amount of zero or more');
  if (!Number.isInteger(basisPoints) || basisPoints < 0 || basisPoints > 10_000) {
    throw new RuleError('percentOutOfRange', 'A percentage must be from 0 to 10,000 basis points');
  }
  return toPaisa(Number((BigInt(amount) * BigInt(basisPoints) + 5_000n) / 10_000n));
}

/** Rs 1,250 or Rs 1,250.50. Paisa appear only when they are not zero. */
export function formatRupees(amount: Paisa): string {
  const positive = Math.abs(amount);
  const whole = Math.floor(positive / 100)
    .toString()
    .replace(/\B(?=(\d{3})+$)/g, ',');
  const remainder = positive % 100;
  const decimals = remainder === 0 ? '' : `.${remainder.toString().padStart(2, '0')}`;
  return `${amount < 0 ? '-' : ''}Rs ${whole}${decimals}`;
}
