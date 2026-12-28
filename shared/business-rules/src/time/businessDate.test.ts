import assert from 'node:assert/strict';
import { test } from 'vitest';
import { businessDate, businessDayRange, daysBefore } from './businessDate.ts';

test('a sale after midnight belongs to the day before until the day ends', () => {
  const oneAmInPakistan = new Date('2026-12-28T20:00:00Z');
  assert.equal(businessDate(oneAmInPakistan, 0), '2026-12-29');
  assert.equal(businessDate(oneAmInPakistan, 240), '2026-12-28');
  assert.equal(businessDate(new Date('2026-12-28T23:00:00Z'), 240), '2026-12-29');
  assert.equal(businessDate(new Date('2026-12-31T22:59:59Z'), 240), '2026-12-31');
});

test('a wrong day end or time is refused', () => {
  assert.throws(() => businessDate(new Date(), 720), { code: 'dayEndInvalid' });
  assert.throws(() => businessDate(new Date('not a time'), 0), { code: 'timeInvalid' });
});

test('a business day runs from one day end to the next', () => {
  const { start, end } = businessDayRange('2026-12-28', 240);
  assert.deepEqual([start.toISOString(), end.toISOString()], ['2026-12-27T23:00:00.000Z', '2026-12-28T23:00:00.000Z']);
  assert.equal(businessDate(new Date(end.getTime() - 1), 240), '2026-12-28');
  assert.equal(businessDate(end, 240), '2026-12-29');
  assert.equal(daysBefore('2027-01-02', 6), '2026-12-27');
  assert.throws(() => businessDayRange('2026-02-30', 240), { code: 'dateInvalid' });
});
