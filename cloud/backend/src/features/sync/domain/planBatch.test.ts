import assert from 'node:assert/strict';
import { createUuidV7 } from '@ruby/business-rules';
import { test } from 'vitest';
import { planBatch, type FingerprintedEntry, type Receipt } from './planBatch.ts';

const deviceId = createUuidV7(new Date());
const item = (sequence: number): FingerprintedEntry => ({
  fingerprint: `content ${sequence}`,
  entry: {
    mutationId: createUuidV7(new Date()),
    deviceId,
    sequence,
    schemaVersion: 1,
    kind: 'orderCreated',
    recordId: createUuidV7(new Date()),
    staffId: deviceId,
    occurredAt: '2026-12-28T09:00:00.000Z',
    payload: {},
  },
});
const receiptsFor = (items: FingerprintedEntry[], changes: Partial<Receipt> = {}): Map<string, Receipt> =>
  new Map(
    items.map(({ entry, fingerprint }) => [
      entry.mutationId,
      { mutationId: entry.mutationId, deviceId, fingerprint, outcome: 'applied', reviewReason: null, ...changes },
    ]),
  );

test('known entries are answered again and only new ones are saved', () => {
  const batch = [item(4), item(5), item(6)];
  const plan = planBatch(batch, deviceId, 5, receiptsFor(batch.slice(0, 2)));
  assert.deepEqual(plan, {
    kind: 'accepted',
    repeated: batch.slice(0, 2).map(({ entry }) => ({
      mutationId: entry.mutationId,
      sequence: entry.sequence,
      outcome: 'applied',
      reviewReason: null,
    })),
    fresh: [batch[2]],
  });
});

test('reused IDs, reused numbers, gaps and wrong order are refused', () => {
  const batch = [item(1), item(2)];
  const refusal = (...input: Parameters<typeof planBatch>): unknown => {
    const plan = planBatch(...input);
    return plan.kind === 'refused' ? plan.code : plan.kind;
  };
  const [first, second] = batch as [FingerprintedEntry, FingerprintedEntry];
  assert.equal(refusal(batch, deviceId, 2, receiptsFor(batch, { fingerprint: 'other' })), 'mutationReused');
  assert.equal(refusal(batch, deviceId, 0, receiptsFor(batch, { deviceId: 'another device' })), 'mutationReused');
  assert.equal(
    refusal([first, { ...second, entry: { ...first.entry, sequence: 2 } }], deviceId, 0, new Map()),
    'mutationReused',
  );
  assert.equal(refusal(batch, deviceId, 2, new Map()), 'sequenceReused');
  assert.equal(refusal([second, first], deviceId, 0, new Map()), 'entriesOutOfOrder');
  assert.deepEqual(planBatch([second], deviceId, 0, new Map()), {
    kind: 'refused',
    code: 'sequenceGap',
    expectedSequence: 1,
  });
});
