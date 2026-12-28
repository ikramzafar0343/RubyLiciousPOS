import { cpSync, existsSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const root = join(import.meta.dirname, '..');

export type Target = 'win32' | 'linux';

interface PackageFile {
  readonly version: string;
}

/** Collects only what the installed app needs: the built app and the two native parts for this system. */
export function stageApp(folder: string, target: Target, version: string): void {
  if (!existsSync(join(root, 'dist/main.mjs'))) throw new Error('Build the app first: pnpm build:app');
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(folder, { recursive: true });
  cpSync(join(root, 'dist'), join(folder, 'dist'), { recursive: true });

  const own = createRequire(join(root, 'package.json'));
  const sqlite = folderOf(own, 'better-sqlite3');
  const koffi = folderOf(own, 'koffi');
  const koffiPart = `@koromix/koffi-${target}-x64`;
  const modules = join(folder, 'node_modules');
  copyParts(sqlite, join(modules, 'better-sqlite3'), [
    'package.json',
    'LICENSE',
    'lib',
    `prebuilds/${target}-x64.node`,
  ]);
  copyAll(koffi, join(modules, 'koffi'), ['doc', 'src', 'vendor']);
  copyAll(folderOf(createRequire(join(koffi, 'package.json')), koffiPart), join(modules, koffiPart), []);

  const appPackage = {
    name: 'ruby-licious-pos',
    productName: 'Ruby Licious POS',
    description: 'Ruby Licious POS',
    author: 'Ruby Licious',
    version,
    private: true,
    type: 'module',
    main: 'dist/main.mjs',
  };
  writeFileSync(join(folder, 'package.json'), `${JSON.stringify(appPackage, null, 2)}\n`);
}

export const versionOf = (packageFolder: string): string =>
  (JSON.parse(readFileSync(join(packageFolder, 'package.json'), 'utf8')) as PackageFile).version;

export function folderOf(from: NodeJS.Require, name: string): string {
  for (const place of from.resolve.paths(name) ?? []) {
    if (existsSync(join(place, name, 'package.json'))) return realpathSync(join(place, name));
  }
  throw new Error(`${name} is not installed. Run: pnpm install`);
}

function copyParts(from: string, to: string, parts: readonly string[]): void {
  for (const part of parts) {
    mkdirSync(dirname(join(to, part)), { recursive: true });
    cpSync(join(from, part), join(to, part), { recursive: true });
  }
}

function copyAll(from: string, to: string, without: readonly string[]): void {
  const left = without.map((name) => join(from, name));
  cpSync(from, to, { recursive: true, filter: (path) => !left.includes(path) });
}
