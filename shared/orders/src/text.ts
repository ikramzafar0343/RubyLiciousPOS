/** The first letters of one or two names, such as CO for "Cashier One". */
export function initialsOf(name: string): string {
  const letters = name.split(/\s+/).flatMap((word) => Array.from(word).slice(0, 1));
  return letters.slice(0, 2).join('').toUpperCase() || '?';
}

export const digitsOnly = (typed: string, maximum: number): string => typed.replace(/\D/g, '').slice(0, maximum);

/** What a phone number may contain: numbers, a plus, spaces and dashes. */
export const phoneText = (typed: string): string => typed.replace(/[^\d+ -]/g, '').slice(0, 20);

export const countText = (count: number, one: string, many: string): string =>
  `${count.toLocaleString('en-US')} ${count === 1 ? one : many}`;

/** An empty text is saved as nothing. */
export const textOrNull = (typed: string): string | null => (typed.trim() === '' ? null : typed.trim());
