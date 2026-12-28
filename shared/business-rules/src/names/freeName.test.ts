import assert from 'node:assert/strict';
import { test } from 'vitest';
import { numberedName } from './freeName.ts';

test('a name that is in use gets a number and never grows too long', () => {
  assert.equal(numberedName('Cola', 1, 60), 'Cola');
  assert.equal(numberedName('Cola', 2, 60), 'Cola (2)');
  assert.equal(numberedName('Chicken burger', 12, 12), 'Chicken (12)');
  assert.equal(numberedName('Ab \u{1F354}\u{1F354}', 2, 9), 'Ab \u{1F354} (2)');
});
