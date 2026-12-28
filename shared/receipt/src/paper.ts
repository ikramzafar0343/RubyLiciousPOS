/** `tall` has letters of double height, `large` of double height and width. */
export type LetterSize = 'normal' | 'tall' | 'large';

/** One part of a paper, from top to bottom. The text is already clean. */
export type PaperPart =
  | {
      readonly kind: 'words';
      readonly text: string;
      readonly size: LetterSize;
      readonly isBold: boolean;
      readonly isCentred: boolean;
    }
  /** Words on the left and an amount at the right edge. The amount is never cut or moved to another item. */
  | {
      readonly kind: 'amount';
      readonly text: string;
      readonly amount: string;
      readonly size: 'normal' | 'tall';
      readonly isBold: boolean;
    }
  | { readonly kind: 'line' }
  | { readonly kind: 'space' }
  | { readonly kind: 'logo' };

export type Paper = readonly PaperPart[];

/** Letters in one line of an 80 mm printer. Most have 48, some have 42. */
export type PaperColumns = 42 | 48;

interface Look {
  readonly size?: LetterSize;
  readonly isBold?: boolean;
  readonly isCentred?: boolean;
}

export const words = (text: string, look: Look = {}): PaperPart => ({
  kind: 'words',
  text,
  size: look.size ?? 'normal',
  isBold: look.isBold ?? false,
  isCentred: look.isCentred ?? false,
});
export const centred = (text: string, look: Look = {}): PaperPart => words(text, { ...look, isCentred: true });

/** Nothing for an empty text, such as a restaurant without an Instagram name. */
export const optional = (text: string, make: (text: string) => PaperPart): PaperPart[] =>
  text === '' ? [] : [make(text)];
