import { isPlain } from './printText.ts';
import type { LetterSize, Paper, PaperColumns } from './paper.ts';

/** A black and white picture. Each byte holds 8 dots from left to right, and 1 is black. */
export interface Picture {
  readonly widthBytes: number;
  readonly height: number;
  readonly dots: Uint8Array;
}

/** Text that the printer has no letters for, such as Urdu. The app draws it (PRN-18). */
export interface TextToDraw {
  readonly text: string;
  readonly size: LetterSize;
  readonly isBold: boolean;
  readonly isCentred: boolean;
}

export const dotsPerLetter = 12;
export const widthInDots = (columns: PaperColumns): number => columns * dotsPerLetter;

/** The same words in another size need another picture. */
export const drawingKey = ({ text, size, isBold, isCentred }: TextToDraw): string =>
  JSON.stringify([text, size, isBold, isCentred]);

export function textsToDraw(paper: Paper): TextToDraw[] {
  const found = new Map<string, TextToDraw>();
  for (const part of paper) {
    if (part.kind !== 'words' && part.kind !== 'amount') continue;
    if (isPlain(part.text)) continue;
    const drawing = toDrawing(part);
    found.set(drawingKey(drawing), drawing);
  }
  return [...found.values()];
}

export const toDrawing = (part: {
  readonly text: string;
  readonly size: LetterSize;
  readonly isBold: boolean;
  readonly isCentred?: boolean;
}): TextToDraw => ({
  text: part.text,
  size: part.size,
  isBold: part.isBold,
  isCentred: part.isCentred ?? false,
});
