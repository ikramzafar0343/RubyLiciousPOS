import assert from 'node:assert/strict';
import { createUuidV7, rupees } from '@ruby/business-rules';
import { makeOrder } from '@ruby/orders/test-support';
import { afterEach, beforeEach, test } from 'vitest';
import { manager, TestPhone } from '../../../test-support/testPhone.ts';

let phone: TestPhone;
beforeEach(async () => {
  phone = await TestPhone.selling();
});
afterEach(() => phone.close());

const newId = (): string => createUuidV7(phone.time);
const move = (direction: 'in' | 'out', amount: number) => ({
  ...{ movementId: newId(), direction, amountPaisa: rupees(amount), reason: 'Change for the drawer' },
});

test('the shift counts opening cash, cash sales and cash moved, and says what is missing', async () => {
  await phone.do('saveOrder', makeOrder());
  const card = { paymentId: newId(), method: 'card' as const, amountPaisa: rupees(1_350), tenderedPaisa: null };
  await phone.do('saveOrder', makeOrder({ payment: { ...card, reference: '1234' } }));
  assert.equal(await phone.fails('moveCash', { ...move('out', 100), manager: null }), 'managerNeeded');
  const out = move('out', 100);
  await phone.do('moveCash', { ...out, manager });
  await phone.do('moveCash', { ...out, manager });
  await phone.do('moveCash', { ...move('in', 500), manager });
  assert.equal(await phone.fails('moveCash', { ...move('out', 99_999), manager }), 'drawerTooLow');
  const shift = await phone.do('readShift', null);
  assert.deepEqual(shift.money, {
    openingPaisa: rupees(5_000),
    takenPaisa: rupees(1_350),
    refundedPaisa: 0,
    putInPaisa: rupees(500),
    takenOutPaisa: rupees(100),
  });
  assert.deepEqual(
    shift.movements.map(({ direction, staffName }) => [direction, staffName]),
    [
      ['in', 'Test cashier'],
      ['out', 'Test cashier'],
    ],
  );
  const close = { shiftId: shift.shiftId, countedPaisa: rupees(6_700) };
  assert.equal((await phone.do('closeShift', close)).differencePaisa, rupees(50) * -1);
  assert.equal((await phone.do('closeShift', close)).differencePaisa, rupees(50) * -1, 'a second tap');
  assert.equal((await phone.do('readStatus', null)).phase, 'startShift');
  assert.equal(await phone.fails('saveOrder', makeOrder()), 'shiftNotOpen');
  const closes = await phone.read(async (tables) =>
    (await tables.all('outbox')).filter(({ entry }) => entry.kind === 'shiftClosed'),
  );
  assert.equal(closes.length, 1);
});

test('only one shift can be open', async () => {
  const { shiftId } = await phone.do('readShift', null);
  await phone.do('startShift', { shiftId, openingPaisa: rupees(5_000) });
  assert.equal(await phone.fails('startShift', { shiftId: newId(), openingPaisa: rupees(1) }), 'shiftAlreadyOpen');
});
