import assert from 'node:assert/strict';
import { test } from 'vitest';
import { checkPermission } from './permissions.ts';

test('a cashier sells freely but needs a manager for risky actions', () => {
  assert.equal(checkPermission('cashier', 'createOrder'), 'allowed');
  assert.equal(checkPermission('cashier', 'refund'), 'needsManager');
  assert.equal(checkPermission('cashier', 'cancelOrder'), 'needsManager');
  assert.equal(checkPermission('cashier', 'manageStaff'), 'refused');
});

test('a manager can do every action', () => {
  assert.equal(checkPermission('manager', 'refund'), 'allowed');
  assert.equal(checkPermission('manager', 'manageSettings'), 'allowed');
});
