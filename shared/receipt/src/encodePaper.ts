import { RuleError } from '@ruby/business-rules';
import type { LetterSize, Paper, PaperColumns, PaperPart } from './paper.ts';
import { drawingKey, toDrawing, widthInDots, type Picture, type TextToDraw } from './pictures.ts';
import { isPlain, wrapText } from './printText.ts';

const escape = 0x1b;
const group = 0x1d;
const newLine = 0x0a;
/** `ESC @`, then the code page, left side, normal letters. Nothing is kept from the last paper (PRN-12). */
const begin = [escape, 0x40, escape, 0x74, 0, escape, 0x61, 0, escape, 0x45, 0, group, 0x21, 0];
/** Moves the paper to the knife and cuts it. */
const cut = [group, 0x56, 66, 0];
const sizeCodes: Readonly<Record<LetterSize, number>> = { normal: 0x00, tall: 0x01, large: 0x11 };
/** Low-cost printers have little memory, so a picture is sent in strips. */
const rowsPerStrip = 96;

export interface PaperPictures {
  readonly texts: ReadonlyMap<string, Picture>;
  /** A receipt without its logo is still a full receipt. */
  readonly logo: Picture | null;
}

export const noPictures: PaperPictures = { texts: new Map(), logo: null };

/** The bytes for an ESC/POS printer. It refuses the whole paper when any words or money would print wrong (PRN-20). */
export function encodePaper(paper: Paper, columns: PaperColumns, pictures: PaperPictures = noPictures): Uint8Array {
  const bytes: number[] = [...begin];
  for (const part of paper) encodePart(bytes, part, columns, pictures);
  bytes.push(...cut);
  return Uint8Array.from(bytes);
}

/** Opens the cash drawer that is connected to the printer. */
export function encodeDrawer(): Uint8Array {
  return Uint8Array.of(escape, 0x40, escape, 0x70, 0, 25, 250);
}

function encodePart(bytes: number[], part: PaperPart, columns: PaperColumns, pictures: PaperPictures): void {
  switch (part.kind) {
    case 'line':
      writeLine(bytes, '-'.repeat(columns));
      return;
    case 'space':
      bytes.push(newLine);
      return;
    case 'logo':
      if (pictures.logo) writePicture(bytes, pictures.logo, true, columns);
      return;
    case 'words': {
      if (!isPlain(part.text)) {
        writePicture(bytes, findDrawing(part, pictures), part.isCentred, columns);
        return;
      }
      setLook(bytes, part);
      for (const line of wrapText(part.text, part.size === 'large' ? columns / 2 : columns)) writeLine(bytes, line);
      setLook(bytes, { size: 'normal', isBold: false });
      return;
    }
    case 'amount': {
      const isDrawn = !isPlain(part.text);
      if (isDrawn) writePicture(bytes, findDrawing(part, pictures), false, columns);
      setLook(bytes, part);
      for (const line of amountLines(isDrawn ? '' : part.text, part.amount, columns)) writeLine(bytes, line);
      setLook(bytes, { size: 'normal', isBold: false });
    }
  }
}

/** The amount stands on the first line of its item, at the right edge. Long names go on below it. */
export function amountLines(text: string, amount: string, columns: number): string[] {
  const space = 2;
  if (!isPlain(amount) || amount === '' || amount.length + space > columns / 2) {
    throw new RuleError('amountCannotPrint', 'An amount does not fit on the paper');
  }
  const [first = '', ...rest] = wrapText(text, columns - amount.length - space);
  return [first.padEnd(columns - amount.length) + amount, ...rest];
}

function setLook(
  bytes: number[],
  look: { readonly size: LetterSize; readonly isBold: boolean; readonly isCentred?: boolean },
): void {
  bytes.push(escape, 0x61, look.isCentred ? 1 : 0, escape, 0x45, look.isBold ? 1 : 0, group, 0x21);
  bytes.push(sizeCodes[look.size]);
}

function writeLine(bytes: number[], line: string): void {
  for (let index = 0; index < line.length; index += 1) bytes.push(line.charCodeAt(index));
  bytes.push(newLine);
}

function findDrawing(part: Omit<TextToDraw, 'isCentred'>, pictures: PaperPictures): Picture {
  const picture = pictures.texts.get(drawingKey(toDrawing(part)));
  if (!picture) throw new RuleError('textCannotPrint', 'Some words on this paper cannot be printed');
  return picture;
}

function writePicture(bytes: number[], picture: Picture, isCentred: boolean, columns: PaperColumns): void {
  const { widthBytes, height } = picture;
  if (widthBytes * 8 > widthInDots(columns) || picture.dots.length !== widthBytes * height) {
    throw new RuleError('pictureCannotPrint', 'A picture on this paper has the wrong size');
  }
  const dots = withoutCommands(picture.dots);
  bytes.push(escape, 0x61, isCentred ? 1 : 0);
  for (let top = 0; top < height; top += rowsPerStrip) {
    const rows = Math.min(rowsPerStrip, height - top);
    bytes.push(group, 0x76, 0x30, 0, widthBytes & 0xff, widthBytes >> 8, rows & 0xff, rows >> 8);
    for (let index = top * widthBytes; index < (top + rows) * widthBytes; index += 1) bytes.push(dots[index] ?? 0);
  }
  bytes.push(escape, 0x61, 0);
}

/**
 * Some printers obey a real-time command even inside a picture (PRN-15). Those begin with the byte 0x10, followed by
 * 0x04, 0x05 or 0x14. One dot is left out there, which nobody can see.
 */
export function withoutCommands(dots: Uint8Array): Uint8Array {
  const safe = Uint8Array.from(dots);
  for (let index = 0; index + 1 < safe.length; index += 1) {
    const next = safe[index + 1];
    if (safe[index] === 0x10 && (next === 0x04 || next === 0x05 || next === 0x14)) safe[index] = 0;
  }
  return safe;
}
