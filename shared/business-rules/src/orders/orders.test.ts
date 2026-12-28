import assert from 'node:assert/strict';
import { test } from 'vitest';
import { rupees, toPaisa } from '../money/paisa.ts';
import { formatOrderNumber } from './orderNumber.ts';
import { canMoveStage, moveStage, orderStages } from './orderStage.ts';
import { calculateOrderTotals, type OrderLineAmounts } from './orderTotals.ts';

const none = toPaisa(0);
const line = (price: number, quantity: number, discount = 0): OrderLineAmounts => ({
  unitPricePaisa: rupees(price),
  quantity,
  discountPaisa: rupees(discount),
});

test('a total is items minus discounts plus charges plus tax', () => {
  const totals = calculateOrderTotals({
    lines: [line(550, 2, 100), line(120, 3)],
    discountPaisa: rupees(60),
    chargesPaisa: rupees(150),
    taxPaisa: rupees(10),
  });
  assert.equal(totals.linesPaisa, rupees(1_360));
  assert.equal(totals.totalPaisa, rupees(1_460));
});

test('1,000 random orders always add up and are never negative', () => {
  let seed = 7;
  const next = (limit: number): number => {
    seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
    return seed % limit;
  };
  for (let count = 0; count < 1_000; count += 1) {
    const lines = Array.from({ length: 1 + next(12) }, () => {
      const price = 1 + next(3_000);
      const quantity = 1 + next(9);
      return line(price, quantity, next(price * quantity));
    });
    const expectedLines = lines.reduce(
      (sum, item) => sum + item.unitPricePaisa * item.quantity - item.discountPaisa,
      0,
    );
    const discountPaisa = toPaisa(next(expectedLines));
    const chargesPaisa = toPaisa(next(50_000));
    const taxPaisa = toPaisa(next(50_000));
    const totals = calculateOrderTotals({ lines, discountPaisa, chargesPaisa, taxPaisa });
    assert.equal(totals.totalPaisa, expectedLines - discountPaisa + chargesPaisa + taxPaisa);
    assert.ok(totals.totalPaisa > 0);
  }
});

test('impossible orders are refused', () => {
  const base = { discountPaisa: none, chargesPaisa: none, taxPaisa: none };
  assert.throws(() => calculateOrderTotals({ ...base, lines: [] }), { code: 'orderEmpty' });
  assert.throws(() => calculateOrderTotals({ ...base, lines: [line(100, 0)] }), { code: 'quantityInvalid' });
  assert.throws(() => calculateOrderTotals({ ...base, lines: [line(100, 1.5)] }), { code: 'quantityInvalid' });
  assert.throws(() => calculateOrderTotals({ ...base, lines: [line(100, 1, 101)] }), { code: 'lineDiscountTooLarge' });
  assert.throws(() => calculateOrderTotals({ ...base, lines: [line(-5, 1)] }), { code: 'unitPriceInvalid' });
  assert.throws(() => calculateOrderTotals({ ...base, lines: [line(100, 1)], discountPaisa: rupees(101) }), {
    code: 'orderDiscountTooLarge',
  });
  assert.throws(() => calculateOrderTotals({ ...base, lines: [line(100, 1, 100)] }), { code: 'orderTotalZero' });
});

test('only the approved stage moves are possible', () => {
  const allowed = orderStages.flatMap((from) =>
    orderStages.filter((to) => canMoveStage(from, to)).map((to) => `${from}>${to}`),
  );
  assert.deepEqual(allowed, [
    'held>kitchen',
    'held>cancelled',
    'kitchen>ready',
    'kitchen>cancelled',
    'ready>completed',
    'ready>cancelled',
  ]);
  assert.equal(moveStage('held', 'kitchen'), 'kitchen');
  assert.throws(() => moveStage('completed', 'kitchen'), { code: 'stageMoveNotAllowed' });
});

test('order numbers show the device', () => {
  assert.equal(formatOrderNumber('D1', 45), 'D1-045');
  assert.equal(formatOrderNumber('M12', 1_200), 'M12-1200');
  assert.throws(() => formatOrderNumber('desk', 1), { code: 'numberSeriesInvalid' });
  assert.throws(() => formatOrderNumber('D1', 0), { code: 'orderNumberInvalid' });
});
