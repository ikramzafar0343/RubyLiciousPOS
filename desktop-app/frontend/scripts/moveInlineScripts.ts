import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

/**
 * Next.js writes small scripts inside every page. The app forbids inline scripts (ELE-10), so each one becomes
 * a file next to the others, in the same place and order. A page with an inline style stops the build.
 */
const output = join(import.meta.dirname, '..', 'out');
const inlineScript = /<script(?![^>]*\ssrc=)([^>]*)>([\s\S]*?)<\/script>/g;

const files = await readdir(output, { recursive: true });
let moved = 0;
for (const file of files.filter((name) => name.endsWith('.html'))) {
  const path = join(output, file);
  const html = await readFile(path, 'utf8');
  const scripts = [...html.matchAll(inlineScript)];
  let page = html;
  for (const [tag, attributes = '', code = ''] of scripts) {
    const name = `_next/static/inline-${createHash('sha256').update(code).digest('hex').slice(0, 20)}.js`;
    await writeFile(join(output, name), code);
    page = page.replace(tag, () => `<script${attributes} src="/${name}"></script>`);
    moved += 1;
  }
  if (/<[^>]+\sstyle=|<style[\s>]/.test(page.replaceAll(/<script[\s\S]*?<\/script>/g, ''))) {
    throw new Error(`${file} contains an inline style, which the app does not allow`);
  }
  await writeFile(path, page);
}
console.log(`Moved ${moved} inline scripts into files`);
