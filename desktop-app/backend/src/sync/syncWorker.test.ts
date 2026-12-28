import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { SendEntriesRequest, SendEntriesResponse } from '@ruby/contracts';
import { readSyncStatus } from '@ruby/desktop-database';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { makeOrder, openTestDatabase, testStaffId, type TestDatabase } from '../../test-support/orderFixtures.ts';
import { saveNewOrder } from '../features/orders/saveNewOrder.ts';
import { createCloudClient, type CloudAnswer } from '../cloud/cloudClient.ts';
import { BatchSize, retryDelayMs } from './retryDelay.ts';
import { syncOnce, type SyncCloud } from './syncOnce.ts';
import { startSyncWorker } from './syncWorker.ts';

let folder: string;
let database: TestDatabase;
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'ruby-pos-worker-'));
  database = openTestDatabase(join(folder, 'pos.db'));
});
afterEach(() => {
  database.close();
  rmSync(folder, { recursive: true });
});

const sell = (): unknown => saveNewOrder(database, makeOrder(), testStaffId, new Date());
const accept = (request: SendEntriesRequest): CloudAnswer<SendEntriesResponse> => ({
  kind: 'ok',
  body: {
    results: request.entries.map(({ mutationId, sequence }) => ({
      mutationId,
      sequence,
      outcome: 'applied',
      reviewReason: null,
    })),
    confirmedSequence: request.entries.at(-1)?.sequence ?? 0,
    clockDifferenceSeconds: 0,
  },
});
const scripted = (send: (request: SendEntriesRequest) => CloudAnswer<SendEntriesResponse>): SyncCloud => {
  let confirmedSequence = 0;
  return {
    readPicture: () => Promise.reject(new Error('No picture is missing')),
    readStaff: () => Promise.reject(new Error('The staff list did not change')),
    sendEntries: (request) => {
      const answer = send(request);
      if (answer.kind === 'ok') confirmedSequence = answer.body.confirmedSequence;
      return Promise.resolve(answer);
    },
    readChanges: (after) =>
      Promise.resolve({
        kind: 'ok',
        body: {
          changes: [],
          orders: [],
          menuItems: [],
          stockItems: [],
          stockMovements: [],
          people: [],
          nextPosition: after.position,
          nextMark: after.mark,
          hasMore: false,
          confirmedSequence,
          staffVersion: '',
        },
      }),
  };
};
const once = (cloud: SyncCloud) =>
  syncOnce({ database, cloud, signal: new AbortController().signal, batchSize: () => 50 });

test('waits grow up to 60 seconds, are random, and never beat what the cloud asked for', () => {
  const lost = { kind: 'unknown', code: 'x', retryAfterSeconds: 0 } as const;
  const longest = (failures: number): number => retryDelayMs(failures, lost, () => 1);
  assert.deepEqual([1, 2, 3, 6, 50, 5_000].map(longest), [2_000, 4_000, 8_000, 60_000, 60_000, 60_000]);
  assert.equal(
    retryDelayMs(3, lost, () => 0),
    250,
  );
  assert.ok(retryDelayMs(1, { ...lost, retryAfterSeconds: 30 }, () => 0) >= 30_000);
});

test('after an outage of many hours, requests are full size again after five successes', () => {
  const size = new BatchSize(50);
  for (let failure = 0; failure < 5_000; failure += 1) size.requestBroke();
  const sizes = Array.from({ length: 6 }, () => {
    const now = size.now();
    size.requestWorked();
    return now;
  });
  assert.deepEqual(sizes, [1, 3, 6, 12, 25, 50]);
});

test('a new sale is sent at once after a wake, without waiting for the next check', async () => {
  const worker = startSyncWorker(database, scripted(accept));
  await expect.poll(() => worker.lastResult()?.kind).toBe('upToDate');
  sell();
  worker.wake();
  await expect.poll(() => readSyncStatus(database).waiting, { timeout: 1_000 }).toBe(0);
  await worker.stop();
});

test('the worker keeps trying after failures and faults, and loses nothing', async () => {
  sell();
  let calls = 0;
  const worker = startSyncWorker(
    database,
    scripted((request) => {
      calls += 1;
      if (calls === 1) throw new Error('a fault inside the app');
      if (calls === 2) return { kind: 'unknown', reason: 'connectionFailed', retryAfterSeconds: 0 };
      return accept(request);
    }),
  );
  await expect.poll(() => readSyncStatus(database).waiting, { timeout: 15_000 }).toBe(0);
  assert.equal(calls, 3);
  await worker.stop();
});

test('a wrong clock reported by the cloud is kept for the screen', async () => {
  sell();
  await once(
    scripted((request) => {
      const answer = accept(request);
      return answer.kind === 'ok' ? { kind: 'ok', body: { ...answer.body, clockDifferenceSeconds: -90 } } : answer;
    }),
  );
  assert.equal(readSyncStatus(database).clockDifferenceSeconds, -90);
});

test('requests get smaller after a broken connection, and grow again with each success', async () => {
  for (let order = 0; order < 200; order += 1) sell();
  const sizes: number[] = [];
  const lost = { kind: 'unknown', reason: 'connectionFailed', retryAfterSeconds: 0 } as const;
  const busy = { kind: 'unknown', reason: 'tooManyRequests', retryAfterSeconds: 1 } as const;
  const worker = startSyncWorker(
    database,
    scripted((request) => {
      sizes.push(request.entries.length);
      if (sizes.length <= 3) return lost;
      if (sizes.length === 5) return busy;
      return accept(request);
    }),
  );
  await expect.poll(() => readSyncStatus(database).waiting, { timeout: 20_000 }).toBe(0);
  await worker.stop();
  // Being told to wait does not make the next request smaller.
  assert.deepEqual(sizes, [50, 25, 12, 6, 12, 12, 25, 50, 50, 50, 7]);
});

test('an answer that leaves out an entry confirms nothing', async () => {
  sell();
  sell();
  const result = await once(
    scripted((request) => {
      const answer = accept(request);
      return answer.kind === 'ok'
        ? { kind: 'ok', body: { ...answer.body, results: answer.body.results.slice(1) } }
        : answer;
    }),
  );
  assert.deepEqual(result, { kind: 'unknown', code: 'answerIncomplete', retryAfterSeconds: 0 });
  assert.equal(readSyncStatus(database).waiting, 2);
});

test('large orders are split into requests that fit the size limit', async () => {
  const [line] = makeOrder().lines;
  assert.ok(line);
  const note = 'ب'.repeat(200);
  for (let order = 0; order < 6; order += 1) {
    const lines = Array.from({ length: 100 }, () => ({ ...line, lineId: globalThis.crypto.randomUUID(), note }));
    saveNewOrder(database, makeOrder({ lines, payment: null }), testStaffId, new Date());
  }
  const sizes: number[] = [];
  await once(
    scripted((request) => {
      sizes.push(Buffer.byteLength(JSON.stringify(request)));
      return accept(request);
    }),
  );
  assert.equal(readSyncStatus(database).waiting, 0);
  assert.ok(sizes.length > 1 && sizes.every((size) => size <= 256 * 1024), String(sizes));
});

test('the device login is never sent over an unprotected address', () => {
  assert.throws(() => createCloudClient('http://pos.example.com', 'x'), /https/);
});
