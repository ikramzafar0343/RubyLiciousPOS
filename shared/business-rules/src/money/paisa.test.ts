import assert from 'node:assert/strict';
import { test } from 'vitest';
import { addPaisa, formatRupees, percentOfPaisa, rupees, toPaisa } from './paisa.ts';

test('money must be whole paisa', () => {
  assert.equal(rupees(550), 55_000);
  assert.throws(() => toPaisa(10.5), { code: 'moneyNotWholePaisa' });
  assert.throws(() => toPaisa(Number.NaN), { code: 'moneyNotWholePaisa' });
  assert.throws(() => addPaisa(toPaisa(Number.MAX_SAFE_INTEGER), toPaisa(1)), { code: 'moneyNotWholePaisa' });
});

test('a percentage rounds half a paisa up, once', () => {
  assert.equal(percentOfPaisa(rupees(550), 1_600), 8_800);
  assert.equal(percentOfPaisa(toPaisa(50), 100), 1);
  assert.equal(percentOfPaisa(toPaisa(49), 100), 0);
  assert.equal(percentOfPaisa(toPaisa(Number.MAX_SAFE_INTEGER), 10_000), Number.MAX_SAFE_INTEGER);
  assert.throws(() => percentOfPaisa(rupees(1), 10_001), { code: 'percentOutOfRange' });
});

test('rupees are shown with commas, and paisa only when needed', () => {
  assert.equal(formatRupees(rupees(1_250)), 'Rs 1,250');
  assert.equal(formatRupees(toPaisa(125_050)), 'Rs 1,250.50');
  assert.equal(formatRupees(toPaisa(5)), 'Rs 0.05');
  assert.equal(formatRupees(rupees(-1_234_567)), '-Rs 1,234,567');
});
