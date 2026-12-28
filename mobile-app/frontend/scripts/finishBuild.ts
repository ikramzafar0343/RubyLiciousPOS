import { createHash } from 'node:crypto';
import { readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { stripTypeScriptTypes } from 'node:module';
import { join } from 'node:path';
import { brotliCompressSync, constants } from 'node:zlib';

/** Makes the built pages strict and keeps them on the phone: no inline scripts, and a service worker with every file. */
const output = join(import.meta.dirname, '..', 'out');
const inlineScript = /<script(?![^>]*\ssrc=)([^>]*)>([\s\S]*?)<\/script>/g;
/** A phone loads at most this much code before the first screen, compressed (UI-31). */
const mostFirstCode = 150 * 1024;

const hashOf = (content: string | Buffer): string => createHash('sha256').update(content).digest('hex').slice(0, 20);
const listFiles = async (): Promise<string[]> => {
  const entries = await readdir(output, { recursive: true, withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name).slice(output.length))
    .sort();
};

/** Next.js writes small scripts inside every page. The app forbids them (PWA-27), so each one becomes a file. */
async function moveInlineScripts(page: string): Promise<void> {
  const path = join(output, page);
  let html = await readFile(path, 'utf8');
  for (const [tag, attributes = '', code = ''] of [...html.matchAll(inlineScript)]) {
    const name = `/_next/static/inline-${hashOf(code)}.js`;
    await writeFile(join(output, name), code);
    html = html.replace(tag, () => `<script${attributes} src="${name}"></script>`);
  }
  if (/<[^>]+\sstyle=|<style[\s>]/.test(html.replaceAll(/<script[\s\S]*?<\/script>/g, ''))) {
    throw new Error(`${page} contains an inline style, which the app does not allow`);
  }
  await writeFile(path, html);
}

/** Compressed in the same way as the server sends it. */
const sizeOf = (code: Buffer): number =>
  brotliCompressSync(code, { params: { [constants.BROTLI_PARAM_QUALITY]: 9 } }).length;

async function checkFirstCode(): Promise<number> {
  const html = await readFile(join(output, 'index.html'), 'utf8');
  let size = 0;
  for (const [tag, address = ''] of html.matchAll(/<script[^>]*\ssrc="([^"]+)"[^>]*>/g)) {
    // Chrome never loads the code for old browsers.
    if (!/\snomodule/i.test(tag)) size += sizeOf(await readFile(join(output, address)));
  }
  if (size > mostFirstCode) throw new Error(`The first code is ${Math.round(size / 1024)} KB, more than allowed`);
  return size;
}

const built = await listFiles();
const isPage = (file: string): boolean => /\.(?:html|txt)$/.test(file);
// The bundler copies the source of the worker, which nothing loads. The server has its own answer for a wrong
// address, and the app has one page, so the other pages of Next.js and their data are not needed.
const unused = built.filter((file) => file.endsWith('.ts') || (isPage(file) && file !== '/index.html'));
for (const file of unused) await rm(join(output, file));
await moveInlineScripts('/index.html');
const firstCode = await checkFirstCode();

const appFiles: Record<string, string> = {};
for (const file of (await listFiles()).filter((name) => name !== '/service-worker.js')) {
  appFiles[file === '/index.html' ? '/' : file] = hashOf(await readFile(join(output, file)));
}
const source = await readFile(join(import.meta.dirname, 'serviceWorker.ts'), 'utf8');
await writeFile(
  join(output, 'service-worker.js'),
  `const appFiles = ${JSON.stringify(appFiles, null, 1)};\n${stripTypeScriptTypes(source)}`,
);
console.log(`${Object.keys(appFiles).length} files work offline. First code: ${Math.round(firstCode / 1024)} KB`);
