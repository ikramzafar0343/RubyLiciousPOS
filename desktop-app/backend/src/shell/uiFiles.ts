import { readFile } from 'node:fs/promises';
import { extname, join, resolve, sep } from 'node:path';
import { isUuid } from '@ruby/business-rules';

export const uiOrigin = 'app://pos';

/** Scripts, styles, fonts and pictures only from the app itself. No inline script, no `eval` (ELE-10). */
export const contentSecurityPolicy = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');

const contentTypes: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.txt': 'text/x-component; charset=utf-8',
  '.woff2': 'font/woff2',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

export interface UiFiles {
  readonly folder: string;
  /** A product photo that a manager added. It lives in the database, not in the app folder. */
  readonly readPicture: (pictureId: string) => Uint8Array | undefined;
}

/** Answers one request of the screen. Nothing outside the packaged UI folder can be read (ELE-07). */
export async function answerUiRequest(files: UiFiles, address: string): Promise<Response> {
  const url = URL.canParse(address) ? new URL(address) : null;
  // `origin` is "null" for our own protocol, so the parts are compared.
  if (url?.protocol !== 'app:' || url.host !== 'pos') return refuse();
  let path: string;
  try {
    path = decodeURIComponent(url.pathname);
  } catch {
    return refuse();
  }
  if (path.includes('\0') || path.includes('\\')) return refuse();
  const picture = /^\/saved-pictures\/([0-9a-f-]{36})\.webp$/.exec(path)?.[1];
  if (picture !== undefined) return answerPicture(files, picture);

  const file = resolve(join(files.folder, path.endsWith('/') ? `${path}index.html` : path));
  const type = contentTypes[extname(file)];
  if (!file.startsWith(resolve(files.folder) + sep) || type === undefined) return refuse();
  try {
    return answer(new Uint8Array(await readFile(file)), type);
  } catch {
    return refuse();
  }
}

function answerPicture(files: UiFiles, pictureId: string): Response {
  const image = isUuid(pictureId) ? files.readPicture(pictureId) : undefined;
  return image ? answer(new Uint8Array(image), 'image/webp') : refuse();
}

const refuse = (): Response => new Response('Not found', { status: 404, headers: { 'content-type': 'text/plain' } });

function answer(body: Uint8Array<ArrayBuffer>, type: string): Response {
  return new Response(body, {
    headers: {
      'content-type': type,
      'content-security-policy': contentSecurityPolicy,
      'x-content-type-options': 'nosniff',
      'cache-control': 'no-store',
    },
  });
}

/** Compares parsed parts, never the start of the text, so `app://pos.example` is not taken for ours. */
export function isOwnPage(address: string | undefined): boolean {
  if (address === undefined || !URL.canParse(address)) return false;
  const url = new URL(address);
  return url.protocol === 'app:' && url.host === 'pos';
}
