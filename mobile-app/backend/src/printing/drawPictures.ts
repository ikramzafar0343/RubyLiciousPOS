import {
  drawingKey,
  encodePaper,
  textsToDraw,
  widthInDots,
  type Paper,
  type PaperColumns,
  type Picture,
  type TextToDraw,
} from '@ruby/receipt';

const logoDots = 208;
const fonts = '"Noto Nastaliq Urdu", "Noto Naskh Arabic", sans-serif';

/** The bytes for the printer. Urdu and the logo are drawn, because printers have no letters for them (PRN-18). */
export async function makeBytes(paper: Paper, columns: PaperColumns): Promise<Uint8Array> {
  const widthDots = widthInDots(columns);
  const texts = new Map(textsToDraw(paper).map((text) => [drawingKey(text), drawText(text, widthDots)]));
  return encodePaper(paper, columns, { texts, logo: await drawLogo() });
}

/** A receipt without its logo is still a full receipt. */
async function drawLogo(): Promise<Picture | null> {
  try {
    const logo = new Image();
    logo.src = '/logo.webp';
    await logo.decode();
    const height = Math.round((logoDots * logo.naturalHeight) / logo.naturalWidth);
    const pen = newPen(logoDots, height);
    pen.drawImage(logo, 0, 0, logoDots, height);
    return toPicture(pen);
  } catch {
    return null;
  }
}

function drawText({ text, size, isBold, isCentred }: TextToDraw, widthDots: number): Picture {
  const letterDots = size === 'normal' ? 28 : 48;
  const font = `${isBold ? 'bold ' : ''}${letterDots}px ${fonts}`;
  const ruler = newPen(8, 8);
  ruler.font = font;
  const lines = wrap(ruler, text, widthDots - 8);
  const lineHeight = Math.ceil(letterDots * 1.8);
  const pen = newPen(widthDots, lineHeight * lines.length);
  // Urdu and Arabic start at the right edge.
  const isFromRight = /^[^\p{L}]*[\p{Script=Arabic}\p{Script=Hebrew}]/u.test(text);
  pen.font = font;
  pen.direction = isFromRight ? 'rtl' : 'ltr';
  pen.textBaseline = 'middle';
  pen.textAlign = isCentred ? 'center' : isFromRight ? 'right' : 'left';
  const x = isCentred ? widthDots / 2 : isFromRight ? widthDots - 4 : 4;
  lines.forEach((line, index) => pen.fillText(line, x, lineHeight * (index + 0.5)));
  return toPicture(pen);
}

/** Breaks at the spaces, and inside a word that is too long, so nothing is cut off at the edge. */
function wrap(pen: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const longer = line === '' ? word : `${line} ${word}`;
    if (pen.measureText(longer).width <= width) {
      line = longer;
      continue;
    }
    if (line !== '') lines.push(line);
    line = '';
    for (const letter of word) {
      if (line !== '' && pen.measureText(line + letter).width > width) {
        lines.push(line);
        line = '';
      }
      line += letter;
    }
  }
  return line === '' ? lines : [...lines, line];
}

function newPen(width: number, height: number): CanvasRenderingContext2D {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const pen = canvas.getContext('2d', { willReadFrequently: true });
  if (!pen) throw new Error('This phone cannot draw');
  pen.fillStyle = 'white';
  pen.fillRect(0, 0, width, height);
  pen.fillStyle = 'black';
  return pen;
}

/** Dark dots become black. */
function toPicture(pen: CanvasRenderingContext2D): Picture {
  const { width, height } = pen.canvas;
  const { data } = pen.getImageData(0, 0, width, height);
  const widthBytes = Math.ceil(width / 8);
  const dots = new Uint8Array(widthBytes * height);
  for (let index = 0; index < width * height; index += 1) {
    const at = index * 4;
    const light = (data[at] ?? 0) * 0.3 + (data[at + 1] ?? 0) * 0.59 + (data[at + 2] ?? 0) * 0.11;
    if (light >= 128) continue;
    const x = index % width;
    const place = Math.floor(index / width) * widthBytes + (x >> 3);
    dots[place] = (dots[place] ?? 0) | (0x80 >> (x & 7));
  }
  return { widthBytes, height, dots };
}
