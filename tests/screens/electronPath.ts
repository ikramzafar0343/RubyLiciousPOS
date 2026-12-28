import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const appFolder = fileURLToPath(new URL('../../desktop-app/backend/', import.meta.url));

/** Electron downloads its program the first time that this is asked. */
export function findElectron(): string {
  const path: unknown = createRequire(join(appFolder, 'package.json'))('electron');
  if (typeof path !== 'string') throw new Error('Electron is not installed');
  return path;
}

/** Runs once before the tests, so test files that start together do not all download it into one folder. */
export default function setup(): void {
  findElectron();
}
