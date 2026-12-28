import assert from 'node:assert/strict';
import { test } from 'vitest';
import { checkNewPin, pinLockSeconds } from './pins.ts';

test('easy PINs and wrong lengths are refused', () => {
  for (const pin of ['0000', '1234', '4321', '7890', '9999']) {
    assert.throws(() => checkNewPin(pin, 'cashier'), { code: 'pinTooEasy' }, pin);
  }
  assert.throws(() => checkNewPin('123456', 'manager'), { code: 'pinTooEasy' });
  for (const pin of ['', '123', '58302', '12a4', '٤٥٢٩']) {
    assert.throws(() => checkNewPin(pin, 'cashier'), { code: 'pinLengthWrong' }, pin);
  }
  assert.throws(() => checkNewPin('5830', 'manager'), { code: 'pinLengthWrong' });
  checkNewPin('5830', 'cashier');
  checkNewPin('583021', 'manager');
});

test('the fifth wrong PIN locks for 30 seconds, then 1, 5 and 15 minutes', () => {
  assert.deepEqual([1, 4, 5, 6, 7, 8, 9, 500].map(pinLockSeconds), [0, 0, 30, 60, 300, 900, 900, 900]);
});
