import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { extname, join, sep } from 'node:path';
import { promisify } from 'node:util';
import { brotliCompress, constants, gzip } from 'node:zlib';
import type { FastifyInstance } from 'fastify';

interface AppFile {
  readonly type: string;
  readonly etag: string;
  readonly cacheControl: string;
  readonly plain: Buffer;
  readonly br: Buffer | null;
  readonly gzip: Buffer | null;
}

/** Every file of the phone app by its address, read once at the start. Nothing else on the disk can be reached. */
export type PhoneAppFiles = ReadonlyMap<string, AppFile>;

const types: Readonly<Record<string, { readonly type: string; readonly isText: boolean }>> = {
  '.html': { type: 'text/html; charset=utf-8', isText: true },
  '.js': { type: 'text/javascript; charset=utf-8', isText: true },
  '.css': { type: 'text/css; charset=utf-8', isText: true },
  '.txt': { type: 'text/plain; charset=utf-8', isText: true },
  '.webmanifest': { type: 'application/manifest+json', isText: true },
  '.woff2': { type: 'font/woff2', isText: false },
  '.webp': { type: 'image/webp', isText: false },
  '.png': { type: 'image/png', isText: false },
};

const compressBrotli = promisify(brotliCompress);
const compressGzip = promisify(gzip);

/** Stops the start when the folder is not a built phone app, so a wrong setting is seen at once. */
export async function readPhoneApp(folder: string): Promise<PhoneAppFiles> {
  const entries = await readdir(folder, { recursive: true, withFileTypes: true });
  const files = new Map<string, AppFile>();
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const path = join(entry.parentPath, entry.name);
    const known = types[extname(entry.name)];
    if (!known) throw new Error(`The phone app has a file of an unknown type: ${path}`);
    const address = `/${path.slice(join(folder, sep).length).split(sep).join('/')}`;
    files.set(address.replace(/\/index\.html$/, '/'), await readAppFile(path, address, known));
  }
  if (!files.has('/') || !files.has(workerAddress)) throw new Error(`There is no built phone app in ${folder}`);
  return files;
}

const workerAddress = '/service-worker.js';

async function readAppFile(
  path: string,
  address: string,
  { type, isText }: { readonly type: string; readonly isText: boolean },
): Promise<AppFile> {
  const plain = await readFile(path);
  const brotliOptions = { params: { [constants.BROTLI_PARAM_QUALITY]: 9 } };
  return {
    type,
    etag: `"${createHash('sha256').update(plain).digest('base64url')}"`,
    cacheControl: cacheControlOf(address),
    plain,
    br: isText ? await compressBrotli(plain, brotliOptions) : null,
    gzip: isText ? await compressGzip(plain, { level: 9 }) : null,
  };
}

function cacheControlOf(address: string): string {
  // A browser must always ask for the newest service worker, or a phone could stay on an old app (PWA-04).
  if (address === workerAddress) return 'no-cache, no-store, must-revalidate';
  // These names change with their content.
  return address.startsWith('/_next/static/') ? 'public, max-age=31536000, immutable' : 'no-cache';
}

/** Only this site's own files may run or load (PWA-27). The Bluetooth printer needs `serial`. */
const safetyHeaders = {
  'content-security-policy':
    "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' blob:; font-src 'self'; " +
    "connect-src 'self'; manifest-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'none'; " +
    "frame-ancestors 'none'",
  'cross-origin-opener-policy': 'same-origin',
  'cross-origin-resource-policy': 'same-origin',
  'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), bluetooth=(), serial=(self)',
  'referrer-policy': 'no-referrer',
  'strict-transport-security': 'max-age=63072000',
  'x-content-type-options': 'nosniff',
};

/** The app and the API share one address, so the phone's login never leaves this site (PWA-26, API-22). */
export function servePhoneApp(app: FastifyInstance, files: PhoneAppFiles): void {
  app.get('/*', async (request, reply) => {
    const file = files.get(request.url.split('?', 1)[0] ?? '');
    if (!file) {
      reply.callNotFound();
      return reply;
    }
    reply.headers({
      ...safetyHeaders,
      'cache-control': file.cacheControl,
      etag: file.etag,
      vary: 'accept-encoding',
    });
    if (request.headers['if-none-match'] === file.etag) return reply.code(304).send();
    const accepted = request.headers['accept-encoding'] ?? '';
    const encoding = (['br', 'gzip'] as const).find((name) => file[name] !== null && accepted.includes(name));
    if (encoding) reply.header('content-encoding', encoding);
    return reply.type(file.type).send(encoding ? file[encoding] : file.plain);
  });
}
