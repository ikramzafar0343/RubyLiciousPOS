import { appendFileSync, existsSync, renameSync, statSync } from 'node:fs';
import { join } from 'node:path';

const maximumBytes = 1_000_000;

/**
 * Writes faults to one small file on this PC. It is never sent anywhere. Only the kind of fault and the place
 * in the code are written, never the message, because a message could hold a name, phone or address (ELE-22).
 */
export function createFaultLog(folder: string): (place: string, error: unknown) => void {
  const file = join(folder, 'faults.log');
  return (place, error) => {
    try {
      if (existsSync(file) && statSync(file).size > maximumBytes) renameSync(file, join(folder, 'faults-old.log'));
      appendFileSync(file, `${JSON.stringify({ time: new Date().toISOString(), place, ...describe(error) })}\n`);
    } catch {
      // A full disk must not stop the counter only because the fault cannot be written.
    }
  };
}

function describe(error: unknown): Record<string, unknown> {
  if (!(error instanceof Error)) return { kind: typeof error };
  const code = 'code' in error ? String(error.code) : undefined;
  const lines = (error.stack ?? '').split('\n').filter((line) => line.trimStart().startsWith('at '));
  return { kind: error.name, code, stack: lines.slice(0, 8).map((line) => line.trim()) };
}
