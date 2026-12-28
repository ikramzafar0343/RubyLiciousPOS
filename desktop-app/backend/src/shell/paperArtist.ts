import { BrowserWindow } from 'electron';
import { drawingKey, type Picture, type TextToDraw } from '@ruby/receipt';
import type { PaperArtist } from '../features/printing/preparePaper.ts';
import { drawPicture, type DrawnPicture, type PictureOrder } from './drawPicture.ts';
import { safeWebPreferences } from './posWindow.ts';
import { uiOrigin } from './uiFiles.ts';

const logoDots = 208;
const drawLimitMs = 8_000;

/**
 * Draws Urdu and the logo with the fonts of Windows. It uses a hidden page of the app that shows only the logo. The
 * page is closed after each paper, so it needs no memory while nothing is printed.
 */
export const paperArtist = (reportFault: (place: string, error: unknown) => void): PaperArtist => ({
  drawTexts: async (texts, widthDots) => {
    const orders = texts.map((text): PictureOrder => ({ kind: 'text', ...orderOf(text), widthDots }));
    const drawn = await draw(orders);
    return new Map(texts.map((text, index) => [drawingKey(text), toPicture(drawn[index])]));
  },
  drawLogo: async () => {
    try {
      const [logo] = await draw([{ kind: 'logo', widthDots: logoDots }]);
      return toPicture(logo);
    } catch (error) {
      // A receipt without its logo is still a full receipt.
      reportFault('drawLogo', error);
      return null;
    }
  },
});

const orderOf = ({ text, size, isBold, isCentred }: TextToDraw) => ({
  text,
  letterDots: size === 'normal' ? 28 : 48,
  isBold,
  isCentred,
});

async function draw(orders: readonly PictureOrder[]): Promise<readonly DrawnPicture[]> {
  const page = new BrowserWindow({ show: false, webPreferences: { ...safeWebPreferences } });
  page.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error('Drawing the paper took too long')), drawLimitMs);
  });
  const work = async (): Promise<readonly DrawnPicture[]> => {
    await page.loadURL(`${uiOrigin}/logo.webp`);
    const script = `(${drawPicture.toString()})(${JSON.stringify(orders)})`;
    return (await page.webContents.executeJavaScript(script)) as readonly DrawnPicture[];
  };
  try {
    return await Promise.race([work(), late]);
  } finally {
    clearTimeout(timer);
    page.destroy();
  }
}

function toPicture(drawn: DrawnPicture | undefined): Picture {
  if (!drawn) throw new Error('A picture of the paper is missing');
  return { ...drawn, dots: Uint8Array.from(Buffer.from(drawn.dots, 'base64')) };
}
