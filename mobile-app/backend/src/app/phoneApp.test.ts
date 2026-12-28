import assert from 'node:assert/strict';
import { rupees } from '@ruby/business-rules';
import { withoutFields, write } from '@ruby/mobile-database';
import { makeOrder } from '@ruby/orders/test-support';
import { afterEach, test } from 'vitest';
import { cashier, TestPhone } from '../../test-support/testPhone.ts';

let phone: TestPhone;
afterEach(() => phone.close());
const day = 24 * 60 * 60;

test('a new phone asks for its code first, then waits for its staff', async () => {
  phone = await TestPhone.install();
  const status = await phone.do('readStatus', null);
  assert.deepEqual([status.phase, status.phoneName, status.sync.connection], ['setup', null, 'connecting']);
  assert.equal(await phone.fails('setUp', { code: 'abc' }), 'setupCodeMistyped');
  const offline = await phone.do('setUp', { code: 'ABCDE-FGHJK' });
  assert.equal(offline.kind, 'unknown', 'without internet nothing is decided');
  assert.equal((await phone.do('readStatus', null)).phase, 'setup');
  await phone.close();
  phone = await TestPhone.ready();
  assert.equal((await phone.do('readStatus', null)).phase, 'locked');
});

test('finished orders leave the phone after 7 days, but never before the cloud has them', async () => {
  phone = await TestPhone.selling();
  const orders = [makeOrder(), makeOrder(), makeOrder(), makeOrder()];
  for (const order of orders) await phone.do('saveOrder', order);
  const { shiftId } = await phone.do('readShift', null);
  await phone.do('closeShift', { shiftId, countedPaisa: rupees(10_400) });
  const [sent, unsent, open, disputed] = orders.map(({ orderId }) => orderId);
  await write(phone.app.database, async (tables) => {
    for (const record of await tables.all('orders')) {
      const stage = record.orderId === open ? 'kitchen' : 'completed';
      const isDisputed = record.orderId === disputed;
      const rest = withoutFields(record, ['openSince']);
      const review = isDisputed ? { reviewReason: 'overpaid', inReview: record.createdAt } : {};
      await tables.put('orders', {
        ...rest,
        stage,
        ...(stage === 'kitchen' ? { openSince: record.createdAt } : {}),
        ...review,
      });
    }
    for (const entry of await tables.all('outbox')) {
      if (entry.recordId === unsent) continue;
      const rest = withoutFields(entry, ['waiting', 'waitingRecord']);
      await tables.put('outbox', { ...rest, confirmedAt: phone.time.toISOString() });
    }
  });
  const kept = () => phone.read(async (tables) => (await tables.all('orders')).map(({ orderId }) => orderId));
  phone.wait(7 * day);
  await phone.app.tidyUp();
  assert.equal((await kept()).length, 4, 'seven days are kept');
  phone.wait(day);
  await phone.app.tidyUp();
  assert.deepEqual(new Set(await kept()), new Set([unsent, open, disputed]));
  assert.ok(!(await kept()).includes(sent ?? ''));
  phone.wait(30 * day);
  await phone.app.tidyUp();
  const outbox = await phone.read((tables) => tables.all('outbox'));
  assert.deepEqual(
    outbox.map(({ recordId }) => recordId),
    [unsent],
    'confirmed entries go after 30 days',
  );
});

test('the screens hear about a change once', async () => {
  phone = await TestPhone.ready();
  const phases: string[] = [];
  Object.assign(phone.app, { onStatus: ({ phase }: { phase: string }) => phases.push(phase) });
  await phone.app.tellStatus();
  await phone.app.tellStatus();
  await phone.do('signIn', cashier);
  await phone.app.tellStatus();
  assert.deepEqual(phases, ['locked', 'startShift']);
});
