import assert from 'node:assert/strict';
import type { StaffMember } from '@ruby/contracts';
import { test } from 'vitest';
import { findStaffChangeProblem } from './checkStaffChange.ts';

const pin = { salt: '00'.repeat(16), hash: '00'.repeat(32) };
const person = (staffId: string, changes: Partial<StaffMember> = {}): StaffMember => ({
  staffId,
  name: 'Test person',
  role: 'cashier',
  isActive: true,
  pin,
  ...changes,
});
const manager = person('a', { role: 'manager' });

test('the last working manager cannot be removed, downgraded or left without a replacement', () => {
  assert.equal(findStaffChangeProblem([manager], { ...manager, isActive: false }), 'lastManager');
  assert.equal(findStaffChangeProblem([manager, person('b')], { ...manager, role: 'cashier' }), 'lastManager');
  const removed = person('b', { role: 'manager', isActive: false });
  assert.equal(findStaffChangeProblem([manager, removed], { ...manager, isActive: false }), 'lastManager');
  const second = person('b', { role: 'manager' });
  assert.equal(findStaffChangeProblem([manager, second], { ...manager, isActive: false }), null);
});

test('the first person is a manager, and nobody works without a PIN', () => {
  assert.equal(findStaffChangeProblem([], person('b')), 'firstMustBeManager');
  assert.equal(findStaffChangeProblem([], manager), null);
  assert.equal(findStaffChangeProblem([manager], person('b', { pin: null })), 'pinMissing');
  assert.equal(findStaffChangeProblem([manager], { ...manager, pin: null, name: 'New name' }), null);
  const cashier = person('b');
  assert.equal(findStaffChangeProblem([manager, cashier], { ...cashier, role: 'manager', pin: null }), 'pinMissing');
});

test('the list stops at 100 people', () => {
  const full = [manager, ...Array.from({ length: 99 }, (_, index) => person(`p${index}`))];
  assert.equal(findStaffChangeProblem(full, person('new')), 'staffListFull');
  assert.equal(findStaffChangeProblem(full, person('p1', { name: 'New name' })), null);
});
