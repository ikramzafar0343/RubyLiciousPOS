import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, test } from 'vitest';
import { answerUiRequest, isOwnPage, type UiFiles } from './uiFiles.ts';

const pictureId = '01900000-0000-7000-8000-000000000001';
let parent: string;
let files: UiFiles;
beforeAll(() => {
  parent = mkdtempSync(join(tmpdir(), 'ruby-pos-ui-'));
  const folder = join(parent, 'ui');
  mkdirSync(join(folder, 'sale'), { recursive: true });
  mkdirSync(join(parent, 'ui-other'));
  writeFileSync(join(folder, 'sale', 'index.html'), '<p>Sale</p>');
  writeFileSync(join(folder, 'settings.json'), '{}');
  writeFileSync(join(parent, 'secret.txt'), 'secret');
  writeFileSync(join(parent, 'ui-other', 'secret.txt'), 'secret');
  files = { folder, readPicture: (id) => (id === pictureId ? new Uint8Array([1, 2, 3]) : undefined) };
});
afterAll(() => rmSync(parent, { recursive: true }));
const statusOf = async (address: string): Promise<number> => (await answerUiRequest(files, address)).status;

test('a page of the app is given with strict rules for its content', async () => {
  const answer = await answerUiRequest(files, 'app://pos/sale/');
  assert.equal(await answer.text(), '<p>Sale</p>');
  const rules = answer.headers.get('content-security-policy') ?? '';
  assert.match(rules, /default-src 'none'/);
  assert.doesNotMatch(rules, /unsafe|\*/);
});

test('nothing outside the folder of the app can be read', async () => {
  for (const path of [
    '../secret.txt',
    '%2e%2e/secret.txt',
    '..%2fsecret.txt',
    '%2e%2e%2fui-other%2fsecret.txt',
    '..%5csecret.txt',
    'sale/%00',
    '%E0%A4%A',
    'settings.json',
    'missing.html',
  ]) {
    assert.equal(await statusOf(`app://pos/${path}`), 404, path);
  }
  for (const address of ['app://other/sale/', 'file:///etc/passwd', 'https://pos/sale/', 'nonsense']) {
    assert.equal(await statusOf(address), 404, address);
  }
});

test('a saved product photo is read by its ID only', async () => {
  assert.equal(await statusOf(`app://pos/saved-pictures/${pictureId}.webp`), 200);
  assert.equal(await statusOf('app://pos/saved-pictures/01900000-0000-7000-8000-000000000002.webp'), 404);
});

test('only pages of the app itself may use the actions of this PC', () => {
  assert.equal(isOwnPage('app://pos/sale/'), true);
  for (const address of [undefined, '', 'app://pos.example/', 'https://pos/', 'app://pos@example/']) {
    assert.equal(isOwnPage(address), false, String(address));
  }
});
