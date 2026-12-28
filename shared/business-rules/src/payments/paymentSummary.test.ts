import assert from 'node:assert/strict';
import { test } from 'vitest';
import { rupees } from '../money/paisa.ts';
import { calculatePaymentSummary } from './paymentSummary.ts';

const total = rupees(550);
const cases = [
  { name: 'nothing received', paid: [], refunded: [], status: 'unpaid', due: 550, over: 0 },
  { name: 'part received', paid: [200], refunded: [], status: 'partly_paid', due: 350, over: 0 },
  { name: 'split payment', paid: [200, 350], refunded: [], status: 'paid', due: 0, over: 0 },
  { name: 'part refunded', paid: [550], refunded: [100], status: 'partly_refunded', due: 0, over: 0 },
  { name: 'fully refunded', paid: [550], refunded: [300, 250], status: 'refunded', due: 0, over: 0 },
  { name: 'cash taken on two devices', paid: [550, 550], refunded: [], status: 'paid', due: 0, over: 550 },
  { name: 'extra cash given back', paid: [550, 550], refunded: [550], status: 'paid', due: 0, over: 0 },
] as const;

for (const example of cases) {
  test(`payment status: ${example.name}`, () => {
    const summary = calculatePaymentSummary(total, example.paid.map(rupees), example.refunded.map(rupees));
    assert.equal(summary.status, example.status);
    assert.equal(summary.duePaisa, rupees(example.due));
    assert.equal(summary.overpaidPaisa, rupees(example.over));
  });
}

test('refunds can never be more than the money received', () => {
  assert.throws(() => calculatePaymentSummary(total, [total], [total, rupees(1)]), { code: 'refundTooLarge' });
  assert.throws(() => calculatePaymentSummary(total, [rupees(0)], []), { code: 'paymentAmountInvalid' });
});
