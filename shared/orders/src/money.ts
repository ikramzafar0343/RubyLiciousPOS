import { formatRupees, rupees, type Paisa } from '@ruby/business-rules';
import { digitsOnly } from './text.ts';

/** What a person types in a money field: whole rupees, up to the given number of digits. */
export const rupeesText = (typed: string, digits = 6): string => digitsOnly(typed, digits);

export const readRupees = (typed: string): Paisa | null => (typed === '' ? null : rupees(Number(typed)));

/** A saved amount as text for a money field, without Rs and commas. */
export const fieldText = (amount: Paisa | null): string =>
  amount === null ? '' : formatRupees(amount).replace('Rs ', '').replaceAll(',', '');
