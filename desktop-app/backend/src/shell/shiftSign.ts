import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** `installer/checkShift.nsh` looks for this file, so an update is not installed during a shift (ELE-24). */
const signName = 'shift-is-open';

export function showShiftSign(
  isOpen: boolean,
  reportFault: (place: string, error: unknown) => void,
  folder = sharedFolder(),
): void {
  if (folder === null) return;
  try {
    mkdirSync(folder, { recursive: true });
    if (isOpen) writeFileSync(join(folder, signName), '');
    else rmSync(join(folder, signName), { force: true });
  } catch (error) {
    // The sign only helps the installer. Selling goes on without it.
    reportFault('shiftSign', error);
  }
}

/** Only Windows has this folder for all its users, and only the Windows installer looks there. */
function sharedFolder(): string | null {
  const shared = process.env['ProgramData'];
  return process.platform === 'win32' && shared !== undefined ? join(shared, 'Ruby Licious POS') : null;
}
