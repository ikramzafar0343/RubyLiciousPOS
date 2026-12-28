import assert from 'node:assert/strict';
import { test } from 'vitest';
import { createSetupCode, formatSetupCode, readSetupCode } from './setupCode.ts';

test('a setup code can be typed as people type it', () => {
  const code = createSetupCode();
  assert.equal(readSetupCode(` ${formatSetupCode(code).toLowerCase()} `), code);
  assert.equal(readSetupCode('oil00-00000'), '0110000000');
  assert.throws(() => readSetupCode('123'), { code: 'setupCodeMistyped' });
  assert.throws(() => readSetupCode('UUUUUUUUUU'), { code: 'setupCodeMistyped' });
});

test('setup codes do not repeat', () => {
  assert.equal(new Set(Array.from({ length: 5_000 }, createSetupCode)).size, 5_000);
});
