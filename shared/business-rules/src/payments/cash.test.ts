import assert from 'node:assert/strict';
import { test } from 'vitest';
import { rupees, toPaisa } from '../money/paisa.ts';
import { expectedInDrawer, likelyCash } from './cash.ts';

test('the drawer is the opening cash plus everything in, less everything out', () => {
  const drawer = {
    openingPaisa: rupees(5_000),
    takenPaisa: rupees(3_350),
    refundedPaisa: rupees(400),
    putInPaisa: rupees(1_000),
    takenOutPaisa: rupees(600),
  };
  assert.equal(expectedInDrawer(drawer), rupees(8_350));
});

test('quick cash amounts are never less than the total and never repeat', () => {
  assert.deepEqual(likelyCash(rupees(850)), [rupees(850), rupees(1_000), rupees(5_000)]);
  assert.deepEqual(likelyCash(rupees(1_200)), [rupees(1_200), rupees(1_500), rupees(2_000), rupees(5_000)]);
  assert.deepEqual(likelyCash(rupees(6_100)), [rupees(6_100), rupees(6_500), rupees(7_000)]);
  assert.deepEqual(likelyCash(toPaisa(0)), []);
});
