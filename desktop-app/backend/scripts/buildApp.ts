import { cpSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { build, type BuildOptions } from 'esbuild';

/** Puts the whole counter app in `dist`: the main process, the preload script, the migrations and the screens. */
const root = join(import.meta.dirname, '..');
const dist = join(root, 'dist');
const screens = join(root, '../frontend/out');
if (!existsSync(join(screens, 'sale/index.html'))) {
  throw new Error('Build the screens first: pnpm --filter @ruby/desktop-frontend build');
}
rmSync(dist, { recursive: true, force: true });
mkdirSync(dist);

const shared: BuildOptions = {
  bundle: true,
  platform: 'node',
  target: 'node24',
  external: ['electron'],
  logLevel: 'warning',
};
await Promise.all([
  build({
    ...shared,
    entryPoints: {
      main: join(root, 'src/shell/main.ts'),
      backupWorker: join(root, 'src/features/backup/backupWorker.ts'),
    },
    outdir: dist,
    outExtension: { '.js': '.mjs' },
    format: 'esm',
    external: ['electron', 'better-sqlite3', 'koffi'],
    // Some packages still use `require`, which an ES module does not have.
    banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
  }),
  build({
    ...shared,
    entryPoints: [join(root, 'src/shell/preload.ts')],
    outfile: join(dist, 'preload.cjs'),
    format: 'cjs',
  }),
]);
// The migration runner reads the numbered SQL files next to the main script.
const migrations = join(root, '../database/migrations');
for (const file of readdirSync(migrations).filter((name) => name.endsWith('.sql'))) {
  cpSync(join(migrations, file), join(dist, file));
}
cpSync(screens, join(dist, 'ui'), { recursive: true });
