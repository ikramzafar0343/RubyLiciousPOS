import assert from 'node:assert/strict';
import { createUuidV7, rupees } from '@ruby/business-rules';
import type { SavedPin } from '@ruby/contracts';
import { applyStaffList } from '@ruby/desktop-database';
import { afterEach, beforeAll, beforeEach, test } from 'vitest';
import {
  newTestDatabase,
  testCashier,
  testManager,
  testManagerId,
  testStaffId,
  type TestDatabase,
} from '../../test-support/orderFixtures.ts';
import { createTestKeeper } from '../../test-support/testKeeper.ts';
import type { ActionName } from '../bridge/index.ts';
import { actionNames } from '../bridge/actionNames.ts';
import { hashPin } from '../security/pinHash.ts';
import { CounterApp } from './counterApp.ts';
import { runAction } from './runAction.ts';

const pins = { cashier: '4826', manager: '583021' };
let saved: { cashier: SavedPin; manager: SavedPin };
let database: TestDatabase;
let close: () => void;
let app: CounterApp;
let faults: unknown[];
beforeAll(async () => {
  saved = { cashier: await hashPin(pins.cashier), manager: await hashPin(pins.manager) };
});
beforeEach(() => {
  ({ database, close } = newTestDatabase());
  applyStaffList(database, {
    staffVersion: 'ab'.repeat(32),
    staff: [
      { ...testCashier, isActive: true, pin: saved.cashier },
      { ...testManager, isActive: true, pin: saved.manager },
    ],
  });
  app = new CounterApp(database, createTestKeeper());
  faults = [];
});
afterEach(() => {
  assert.deepEqual(faults, []);
  close();
});

const codeOf = async (name: ActionName, input: unknown): Promise<string> => {
  const answer = await runAction(app, name, input, (_name, error) => faults.push(error));
  return answer.ok ? 'ok' : answer.code;
};
const stockItem = (): object => ({
  stockItemId: createUuidV7(new Date()),
  name: 'Test cheese',
  unit: 'kg',
  amount: 1_000,
  reorderBelow: 1_000,
});

test('before login only the setup, the status and the login answer', async () => {
  const open: ActionName[] = [
    'readStatus',
    'touch',
    'setUp',
    'startWithoutCloud',
    'addFirstManager',
    'signIn',
    'signOut',
  ];
  const inputs: Partial<Record<ActionName, unknown>> = {
    readBoard: null,
    readMenu: null,
    readStock: null,
    readSettings: null,
    readCart: null,
    readShift: null,
    readActivity: { after: null },
    readDashboard: { period: 'today' },
    deleteProduct: { menuItemId: testStaffId },
    startShift: { shiftId: testStaffId, openingPaisa: 0 },
    saveStock: { item: stockItem(), manager: null },
  };
  for (const [name, input] of Object.entries(inputs)) {
    assert.equal(await codeOf(name as ActionName, input), 'notSignedIn', name);
  }
  for (const name of actionNames.filter((one) => !open.includes(one))) {
    assert.notEqual(await codeOf(name, inputs[name] ?? null), 'ok', name);
  }
});

test('details that are missing, too many or of the wrong kind are refused', async () => {
  assert.equal(await codeOf('signIn', { staffId: testStaffId, pin: pins.cashier }), 'ok');
  for (const [name, input] of [
    ['startShift', null],
    ['startShift', { shiftId: 'x', openingPaisa: 0 }],
    ['startShift', { shiftId: testStaffId, openingPaisa: 1.5 }],
    ['startShift', { shiftId: testStaffId, openingPaisa: -1 }],
    ['startShift', { shiftId: testStaffId, openingPaisa: 0, extra: true }],
    ['readDashboard', { period: 'year' }],
    ['savePicture', { image: 'text' }],
    ['savePicture', { image: new Uint8Array(41 * 1024) }],
    ['saveCart', { cart: 'x'.repeat(200_001) }],
  ] as const) {
    assert.equal(await codeOf(name, input), 'inputInvalid', `${name} ${JSON.stringify(input).slice(0, 60)}`);
  }
});

test('a cashier cannot use the manager screens, also not by asking the app directly', async () => {
  await codeOf('signIn', { staffId: testStaffId, pin: pins.cashier });
  for (const [name, input] of [
    ['readDashboard', { period: 'today' }],
    ['readActivity', { after: null }],
    ['deleteProduct', { menuItemId: testStaffId }],
    ['savePrinterChoices', { connection: 'usb', printsReceipt: true, printsKitchenTicket: true }],
  ] as const) {
    assert.notEqual(await codeOf(name, input), 'ok', name);
  }
});

test('a manager approves one step with a PIN, and the cashier stays logged in', async () => {
  await codeOf('signIn', { staffId: testStaffId, pin: pins.cashier });
  await codeOf('startShift', { shiftId: createUuidV7(new Date()), openingPaisa: rupees(1_000) });
  const move = {
    movementId: createUuidV7(new Date()),
    direction: 'out',
    amountPaisa: rupees(200),
    reason: 'Gas cylinder',
  };
  const approvedBy = (staffId: string, pin: string): object => ({ ...move, manager: { staffId, pin } });
  assert.equal(await codeOf('moveCash', { ...move, manager: null }), 'managerNeeded');
  assert.equal(await codeOf('moveCash', approvedBy(testManagerId, '111111')), 'pinWrong');
  assert.equal(await codeOf('moveCash', approvedBy(testStaffId, pins.cashier)), 'managerNeeded');
  assert.equal(await codeOf('moveCash', approvedBy(testManagerId, pins.manager)), 'ok');
  assert.equal(app.session.requireStaff().staffId, testStaffId);
  assert.equal(
    await codeOf('moveCash', { ...move, movementId: createUuidV7(new Date()), manager: null }),
    'managerNeeded',
  );
});
