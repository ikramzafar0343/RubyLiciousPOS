import assert from 'node:assert/strict';
import { test } from 'vitest';
import { windowsPrinter, type Spooler } from './windowsPrinter.ts';

const paper = Uint8Array.of(1, 2, 3);

/** Stands in for the print service of Windows, so its faults can be tried on every computer. */
function service(parts: Partial<Spooler> = {}): { readonly spooler: Spooler; readonly calls: string[] } {
  const calls: string[] = [];
  const spooler: Spooler = {
    open: () => Promise.resolve(7n),
    readPrinter: () => Promise.resolve({ status: 0, attributes: 0 }),
    write: () => {
      calls.push('write');
      return Promise.resolve({ jobId: 5, isWhole: true });
    },
    readJob: () => Promise.resolve(null),
    removeJob: (_printer, jobId) => {
      calls.push(`remove ${jobId}`);
      return Promise.resolve();
    },
    close: () => {
      calls.push('close');
      return Promise.resolve();
    },
    ...parts,
  };
  return { spooler, calls };
}

test('a paper that left the queue of Windows is only "sent"', async () => {
  const { spooler, calls } = service();
  assert.deepEqual(await windowsPrinter(spooler, 'POS-80').print(paper), { kind: 'sent' });
  assert.deepEqual(calls, ['write', 'close']);
});

test('nothing is sent to a printer that is missing, offline, open or without paper', async () => {
  const at = async (parts: Partial<Spooler>): Promise<unknown> => {
    const { spooler, calls } = service(parts);
    const result = await windowsPrinter(spooler, 'POS-80').print(paper);
    assert.ok(!calls.includes('write'));
    return result;
  };
  const state = (status: number, attributes = 0): Partial<Spooler> => ({
    readPrinter: () => Promise.resolve({ status, attributes }),
  });
  assert.deepEqual(await at({ open: () => Promise.resolve(null) }), { kind: 'notSent', problem: 'printerMissing' });
  assert.deepEqual(await at(state(0, 0x400)), { kind: 'notSent', problem: 'offline' });
  assert.deepEqual(await at(state(0x400000)), { kind: 'notSent', problem: 'coverOpen' });
  assert.deepEqual(await at(state(0x10)), { kind: 'notSent', problem: 'paperOut' });
});

test('a paper that is stuck in Windows is removed, so it cannot come out later as a surprise', async () => {
  const { spooler, calls } = service({ readJob: () => Promise.resolve(0x20) });
  const result = await windowsPrinter(spooler, 'POS-80', 300).print(paper);
  assert.deepEqual(result, { kind: 'unknown', problem: 'offline' });
  assert.deepEqual(calls, ['write', 'remove 5', 'close']);
});

test('a frozen print service blocks no second paper into it', async () => {
  let wake: (value: bigint | null) => void = () => undefined;
  const { spooler } = service({ open: () => new Promise((resolve) => (wake = resolve)) });
  const printer = windowsPrinter(spooler, 'POS-80', 50);
  assert.deepEqual(await printer.print(paper), { kind: 'unknown', problem: 'tooSlow' });
  assert.deepEqual(await printer.print(paper), { kind: 'notSent', problem: 'printerBusy' });
  wake(null);
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.deepEqual(await windowsPrinter(service().spooler, 'POS-80').print(paper), { kind: 'sent' });
});
