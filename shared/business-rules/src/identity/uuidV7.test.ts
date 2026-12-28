import assert from 'node:assert/strict';
import { test } from 'vitest';
import { createUuidV7, isUuid } from './uuidV7.ts';

test('matches the example in RFC 9562', () => {
  const random = Uint8Array.from([0x0c, 0xc3, 0x18, 0xc4, 0xdc, 0x0c, 0x0c, 0x07, 0x39, 0x8f]);
  assert.equal(createUuidV7(new Date(0x017f22e279b0), random), '017f22e2-79b0-7cc3-98c4-dc0c0c07398f');
});

test('100,000 IDs made in the same millisecond are all different and valid', () => {
  const now = new Date('2026-12-28T06:00:00Z');
  const ids = new Set(Array.from({ length: 100_000 }, () => createUuidV7(now)));
  assert.equal(ids.size, 100_000);
  assert.ok([...ids].every(isUuid));
});
