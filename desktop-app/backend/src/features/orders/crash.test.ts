import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'vitest';
import { fileURLToPath } from 'node:url';
import { openTestDatabase, readRows } from '../../../test-support/orderFixtures.ts';

const seller = fileURLToPath(new URL('../../../test-support/sellUntilStopped.ts', import.meta.url));

test('killing the app 10 times while it is selling loses no confirmed order', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'ruby-pos-crash-'));
  const path = join(folder, 'pos.db');
  const confirmed: string[] = [];

  for (let round = 0; round < 10; round += 1) {
    const app = spawn(process.execPath, ['--no-warnings', seller, path], { stdio: ['ignore', 'pipe', 'inherit'] });
    let output = '';
    const stopAfter = 50 + round * 7;
    app.stdout.on('data', (chunk: Buffer) => {
      output += chunk.toString();
      if (output.split('\n').length > stopAfter) app.kill('SIGKILL');
    });
    const [, signal] = (await once(app, 'close')) as [number | null, NodeJS.Signals | null];
    assert.equal(signal, 'SIGKILL', 'the app stopped by itself');
    confirmed.push(...output.split('\n').filter((line) => line.length === 36));
  }

  const database = openTestDatabase(path);
  const read = (sql: string): Array<Record<string, unknown>> => readRows(database, sql);
  const saved = new Set(read('SELECT order_id FROM orders').map((row) => row['order_id']));

  assert.ok(confirmed.length >= 500, `only ${confirmed.length} orders were confirmed`);
  assert.deepEqual(
    confirmed.filter((id) => !saved.has(id)),
    [],
  );
  assert.deepEqual(
    read('PRAGMA integrity_check').map((row) => row['integrity_check']),
    ['ok'],
  );
  assert.deepEqual(read('PRAGMA foreign_key_check'), []);
  assert.deepEqual(
    read(`SELECT o.order_id FROM orders o WHERE
            (SELECT count(*) FROM order_lines l WHERE l.order_id = o.order_id) <> 2
            OR (SELECT coalesce(sum(p.amount_paisa), 0) FROM payments p WHERE p.order_id = o.order_id) <> o.total_paisa
            OR (SELECT count(*) FROM print_jobs j WHERE j.order_id = o.order_id) <> 2
            OR (SELECT count(*) FROM activity_log a WHERE a.record_id = o.order_id) <> 1
            OR (SELECT count(*) FROM sync_outbox s WHERE s.record_id = o.order_id) <> 1`),
    [],
    'an order was only partly saved',
  );
  const [sequence] = read('SELECT count(*) AS total, max(sequence) AS last FROM sync_outbox');
  assert.equal(sequence?.['total'], sequence?.['last'], 'a sync number is missing');

  database.close();
  rmSync(folder, { recursive: true });
});
