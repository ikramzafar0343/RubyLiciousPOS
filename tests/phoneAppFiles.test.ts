import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { buildServer, readPhoneApp } from '@ruby/cloud-backend';
import { TestDatabase } from '@ruby/cloud-database/test-support';
import { afterAll, beforeAll, test } from 'vitest';
import { roomyLimits, settingsFor, type CloudServer } from './support/shop.ts';

const folder = mkdtempSync(join(tmpdir(), 'ruby-phone-app-'));
let cloud: TestDatabase;
let server: CloudServer;
let address: string;

beforeAll(async () => {
  mkdirSync(join(folder, '_next/static'), { recursive: true });
  writeFileSync(join(folder, 'index.html'), '<!doctype html><title>Test page</title>');
  writeFileSync(join(folder, 'service-worker.js'), '// test');
  writeFileSync(join(folder, '_next/static/main-1.js'), 'const test = 1;\n'.repeat(100));
  writeFileSync(join(tmpdir(), 'ruby-secret.txt'), 'secret');
  cloud = await TestDatabase.create();
  server = buildServer({ ...settingsFor(cloud, roomyLimits), phoneApp: await readPhoneApp(folder) });
  address = await server.listen({ host: '127.0.0.1', port: 0 });
});
afterAll(async () => {
  await server.close();
  await cloud.drop();
  rmSync(folder, { recursive: true });
  rmSync(join(tmpdir(), 'ruby-secret.txt'));
});

test('the app is given out with strict headers and is always asked for again', async () => {
  const page = await fetch(`${address}/?view=orders`);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /Test page/);
  assert.equal(page.headers.get('cache-control'), 'no-cache');
  const policy = page.headers.get('content-security-policy') ?? '';
  assert.match(policy, /default-src 'none'; script-src 'self'; style-src 'self';/);
  assert.doesNotMatch(policy, /unsafe|\*|https?:/);
  assert.equal(page.headers.get('x-content-type-options'), 'nosniff');
  const etag = page.headers.get('etag') ?? '';
  assert.equal((await fetch(address, { headers: { 'if-none-match': etag } })).status, 304);

  const worker = await fetch(`${address}/service-worker.js`);
  assert.equal(worker.headers.get('cache-control'), 'no-cache, no-store, must-revalidate');
  const script = await fetch(`${address}/_next/static/main-1.js`);
  assert.equal(script.headers.get('cache-control'), 'public, max-age=31536000, immutable');
});

test('files are sent small, and unchanged for a browser that cannot unpack them', async () => {
  const read = (encoding: string): Promise<{ encoding: string | undefined; body: Buffer }> =>
    new Promise((resolve, reject) => {
      request(`${address}/_next/static/main-1.js`, { headers: { 'accept-encoding': encoding } }, (answer) => {
        const parts: Buffer[] = [];
        answer.on('data', (part: Buffer) => parts.push(part));
        answer.on('end', () => {
          resolve({ encoding: answer.headers['content-encoding'], body: Buffer.concat(parts) });
        });
      })
        .on('error', reject)
        .end();
    });
  const plain = await read('identity');
  assert.equal(plain.encoding, undefined);
  const zipped = await read('gzip');
  assert.equal(zipped.encoding, 'gzip');
  assert.ok(zipped.body.length < plain.body.length / 4);
  assert.deepEqual(gunzipSync(zipped.body), plain.body);
  assert.equal((await read('gzip, deflate, br')).encoding, 'br');
});

test('nothing outside the app can be read, and wrong API addresses stay problems', async () => {
  for (const path of ['/..%2fruby-secret.txt', '/%2e%2e/ruby-secret.txt', '/index.html/', '/api/v1/none', '/none']) {
    const answer = await fetch(address + path);
    assert.equal(answer.status, 404, path);
    assert.equal(answer.headers.get('content-type'), 'application/problem+json; charset=utf-8');
    assert.doesNotMatch(await answer.text(), /secret(?!s)"/);
  }
  await assert.rejects(readPhoneApp(join(folder, '_next')), /There is no built phone app/);
});
