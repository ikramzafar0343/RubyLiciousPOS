import assert from 'node:assert/strict';
import type { ReceivedEntry } from '@ruby/contracts';
import { readWaitingEntries } from '@ruby/desktop-database';
import { cloudTotals, counterTotals, type Counter, type Shop } from './shop.ts';

const orderSql = `SELECT o.order_id AS id, o.order_number AS number, o.total_paisa AS total, p.payment_id AS payment,
  p.amount_paisa AS paid, l.line_id AS line, l.item_name AS item, l.quantity AS quantity
  FROM orders o JOIN order_lines l ON l.order_id = o.order_id LEFT JOIN payments p ON p.order_id = o.order_id
  ORDER BY l.line_id`;

/** Proves nothing was lost, repeated or changed: the same orders, items, payments and money in both places. */
export async function assertCloudHasExactly(shop: Shop, counter: Counter, expectedOrders: number): Promise<void> {
  const local = counter
    .rows(orderSql)
    .map((row) => ({ ...row, total: Number(row['total']), paid: Number(row['paid']) }));
  const remote = await shop.cloud.rows<Record<string, unknown>>(orderSql);
  assert.deepEqual(
    remote.map((row) => ({ ...row, total: Number(row['total']), paid: Number(row['paid']) })),
    local,
  );
  assert.deepEqual(await cloudTotals(shop.cloud), counterTotals(counter));
  assert.equal(new Set(local.map((row) => (row as { id?: unknown }).id)).size, expectedOrders);

  for (const table of ['orders', 'payments', 'sync_entries', 'sync_feed', 'activity_log']) {
    assert.equal(await shop.cloud.count(table), expectedOrders, table);
  }
  const [feed] = await shop.cloud.rows(
    'SELECT min(position)::integer AS first, max(position)::integer AS last FROM sync_feed',
  );
  assert.deepEqual(feed, { first: 1, last: expectedOrders });
  const [device] = await shop.cloud.rows('SELECT last_sequence::integer AS last FROM devices WHERE device_id = $1', [
    counter.device.deviceId,
  ]);
  assert.deepEqual(device, { last: expectedOrders });
  const status = counter.status();
  assert.deepEqual({ waiting: status.waiting, needsReview: status.needsReview }, { waiting: 0, needsReview: 0 });
}

export interface RawAnswer {
  readonly status: number;
  readonly body: Record<string, unknown>;
  readonly headers: Headers;
}

/** Sends entries as a device would, without the counter's own protection. */
export async function sendRaw(
  address: string,
  counter: Counter,
  entries: readonly unknown[],
  changes: { body?: Record<string, unknown>; headers?: Record<string, string> } = {},
): Promise<RawAnswer> {
  const response = await fetch(`${address}/api/v1/sync/entries`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${counter.device.credential}`,
      'content-type': 'application/json',
      ...changes.headers,
    },
    body: JSON.stringify({ deviceTime: new Date().toISOString(), entries, ...changes.body }),
  });
  return {
    status: response.status,
    body: (await response.json()) as Record<string, unknown>,
    headers: response.headers,
  };
}

export function waitingEntries(counter: Counter, limit = 50): ReceivedEntry[] {
  return readWaitingEntries(counter.database, counter.device.deviceId, limit);
}

/** The same numbers on every run, so a failure can be repeated. */
export function seededRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296;
  };
}
