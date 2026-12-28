/** Signs that people type or phones insert, and the plain sign that every printer has. */
const plainSigns: ReadonlyArray<readonly [RegExp, string]> = [
  [/[\u2018\u2019\u201A\u2032]/g, "'"],
  [/[\u201C\u201D\u201E\u2033]/g, '"'],
  [/[\u2010-\u2015\u2212]/g, '-'],
  [/\u2026/g, '...'],
  [/\u00D7/g, 'x'],
];
/** Control characters could give the printer a command. Hidden direction marks could turn text around (PRN-17). */
const hidden = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+/gu;
/** These two join letters correctly in Urdu, so they stay between letters. */
const joiners = /(?<=\p{L})[\u200C\u200D](?=\p{L})/gu;

/** Text that is safe to print: one line, no control characters, no double spaces. */
export function cleanText(text: string): string {
  let clean = '';
  let last = 0;
  for (const match of text.matchAll(joiners)) {
    clean += text.slice(last, match.index).replace(hidden, ' ') + match[0];
    last = match.index + 1;
  }
  clean += text.slice(last).replace(hidden, ' ');
  for (const [sign, plain] of plainSigns) clean = clean.replace(sign, plain);
  return clean.normalize('NFC').replace(/\s+/g, ' ').trim();
}

/** True for text that every ESC/POS printer has in its own letters. Everything else is printed as a picture. */
export const isPlain = (text: string): boolean => /^[\x20-\x7E]*$/.test(text);

/** Breaks plain text into lines at the spaces. A word longer than a line is cut into parts, never dropped. */
export function wrapText(text: string, width: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    let rest = word;
    if (line !== '' && line.length + 1 + rest.length <= width) {
      line = `${line} ${rest}`;
      continue;
    }
    if (line !== '') lines.push(line);
    while (rest.length > width) {
      lines.push(rest.slice(0, width));
      rest = rest.slice(width);
    }
    line = rest;
  }
  if (line !== '' || lines.length === 0) lines.push(line);
  return lines;
}
