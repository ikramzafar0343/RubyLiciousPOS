import assert from 'node:assert/strict';
import { test } from 'vitest';
import { checkVersion } from './checkVersion.ts';

test('the current sync format and the two before it are supported', () => {
  assert.deepEqual(
    [1, 2, 3, 4, 5].map((version) => checkVersion(version, 4)),
    ['tooOld', 'supported', 'supported', 'supported', 'tooNew'],
  );
});
