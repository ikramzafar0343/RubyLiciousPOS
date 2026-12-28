import assert from 'node:assert/strict';
import { test } from 'vitest';
import { formatStockAmount, readStockAmount, stockLevel } from './stockAmount.ts';

test('stock amounts are read and shown without rounding', () => {
  for (const [typed, amount, shown] of [
    ['12', 12_000, '12'],
    ['1.5', 1_500, '1.5'],
    ['0.125', 125, '0.125'],
    ['', 0, '0'],
    ['1200.05', 1_200_050, '1,200.05'],
  ] as const) {
    assert.equal(readStockAmount(typed), amount);
    assert.equal(formatStockAmount(amount), shown);
  }
  for (const typed of ['-1', '1.2345', 'ten', '9999999']) assert.throws(() => readStockAmount(typed), typed);
});

test('the level says out, low or enough', () => {
  assert.deepEqual(
    [stockLevel(0, 5), stockLevel(4_999, 5_000), stockLevel(5_000, 5_000), stockLevel(1, 0)],
    ['out', 'low', 'enough', 'enough'],
  );
});
