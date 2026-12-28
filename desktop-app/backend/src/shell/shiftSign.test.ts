import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, test } from 'vitest';
import { showShiftSign } from './shiftSign.ts';

let folder = '';
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'ruby-pos-sign-'));
});
afterEach(() => rmSync(folder, { recursive: true }));

const noFault = (_place: string, error: unknown): void => assert.fail(String(error));

test('the sign is there only during a shift, under the name that the installer looks for', () => {
  const place = join(folder, 'Ruby Licious POS');
  showShiftSign(false, noFault, place);
  showShiftSign(true, noFault, place);
  assert.ok(existsSync(join(place, 'shift-is-open')));
  showShiftSign(true, noFault, place);
  showShiftSign(false, noFault, place);
  assert.equal(existsSync(join(place, 'shift-is-open')), false);
  const installer = readFileSync(new URL('../../installer/checkShift.nsh', import.meta.url), 'utf8');
  assert.ok(installer.includes('"$APPDATA\\Ruby Licious POS\\shift-is-open"'));
});

test('a sign that cannot be written is reported and stops nothing', () => {
  const places: string[] = [];
  writeFileSync(join(folder, 'file'), '');
  showShiftSign(true, (place) => places.push(place), join(folder, 'file', 'inside'));
  assert.deepEqual(places, ['shiftSign']);
});
