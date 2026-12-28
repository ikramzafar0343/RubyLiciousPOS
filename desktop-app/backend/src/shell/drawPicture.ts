export type PictureOrder =
  | { readonly kind: 'logo'; readonly widthDots: number }
  | {
      readonly kind: 'text';
      readonly text: string;
      readonly letterDots: number;
      readonly isBold: boolean;
      readonly isCentred: boolean;
      readonly widthDots: number;
    };

export interface DrawnPicture {
  readonly widthBytes: number;
  readonly height: number;
  /** Base64. */
  readonly dots: string;
}

/**
 * Runs inside the hidden page, not in the main process. Its source text is sent there, so it can use nothing from
 * outside itself.
 */
export function drawPicture(orders: readonly PictureOrder[]): DrawnPicture[] {
  const fonts = '"Urdu Typesetting", "Noto Naskh Arabic", "Segoe UI", "FreeSerif", sans-serif';
  const newPen = (width: number, height: number): CanvasRenderingContext2D => {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const pen = canvas.getContext('2d', { willReadFrequently: true });
    if (!pen) throw new Error('This page cannot draw');
    pen.fillStyle = '#fff';
    pen.fillRect(0, 0, width, height);
    pen.fillStyle = '#000';
    return pen;
  };
  /** Dark dots become black. */
  const toDots = (pen: CanvasRenderingContext2D): DrawnPicture => {
    const { width, height } = pen.canvas;
    const { data } = pen.getImageData(0, 0, width, height);
    const widthBytes = Math.ceil(width / 8);
    let bits = '';
    for (let y = 0; y < height; y += 1) {
      for (let byteAt = 0; byteAt < widthBytes; byteAt += 1) {
        let byte = 0;
        for (let bit = 0; bit < 8; bit += 1) {
          const x = byteAt * 8 + bit;
          const at = (y * width + x) * 4;
          const light = (data[at] ?? 0) * 0.3 + (data[at + 1] ?? 0) * 0.59 + (data[at + 2] ?? 0) * 0.11;
          if (x < width && light < 128) byte |= 0x80 >> bit;
        }
        bits += String.fromCharCode(byte);
      }
    }
    return { widthBytes, height, dots: btoa(bits) };
  };
  const wrap = (pen: CanvasRenderingContext2D, text: string, width: number): string[] => {
    const lines: string[] = [];
    let line = '';
    // By characters inside a long word, so nothing is ever cut off at the edge.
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
  };

  return orders.map((order) => {
    if (order.kind === 'logo') {
      const image = document.querySelector('img');
      if (!image || image.naturalWidth === 0) throw new Error('The logo is missing');
      const height = Math.round((order.widthDots * image.naturalHeight) / image.naturalWidth);
      const pen = newPen(order.widthDots, height);
      pen.drawImage(image, 0, 0, order.widthDots, height);
      return toDots(pen);
    }
    const font = `${order.isBold ? 'bold ' : ''}${order.letterDots}px ${fonts}`;
    const ruler = newPen(8, 8);
    ruler.font = font;
    const lines = wrap(ruler, order.text, order.widthDots - 8);
    const lineHeight = Math.ceil(order.letterDots * 1.6);
    const pen = newPen(order.widthDots, lineHeight * lines.length);
    // Urdu and Arabic start at the right edge.
    const isFromRight = /^[^\p{L}]*[\p{Script=Arabic}\p{Script=Hebrew}]/u.test(order.text);
    pen.font = font;
    pen.direction = isFromRight ? 'rtl' : 'ltr';
    pen.textBaseline = 'middle';
    pen.textAlign = order.isCentred ? 'center' : isFromRight ? 'right' : 'left';
    const x = order.isCentred ? order.widthDots / 2 : isFromRight ? order.widthDots - 4 : 4;
    lines.forEach((line, index) => pen.fillText(line, x, lineHeight * (index + 0.5)));
    return toDots(pen);
  });
}
