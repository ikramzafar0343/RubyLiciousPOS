import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { build, Platform, type Configuration } from 'electron-builder';
import { checkFuses } from './checkFuses.ts';
import { folderOf, stageApp, versionOf, type Target } from './stageApp.ts';

/**
 * Makes the Windows installer in `release`. With `--unpacked-linux` it makes the same app for Linux without an
 * installer, so the tests can open the packed app. A certificate in CSC_LINK and CSC_KEY_PASSWORD signs the installer.
 */
const root = join(import.meta.dirname, '..');
const target: Target = process.argv.includes('--unpacked-linux') ? 'linux' : 'win32';
const release = join(root, 'release', target);
// Outside this repository, or the packer adds every package that it finds in the folders above.
const staged = mkdtempSync(join(tmpdir(), 'ruby-pos-app-'));
const version = versionOf(join(root, '../..'));
const electronVersion = versionOf(folderOf(createRequire(join(root, 'package.json')), 'electron'));
const isSigned = Boolean(process.env['CSC_LINK']);

const config: Configuration = {
  appId: 'com.rubylicious.pos',
  productName: 'Ruby Licious POS',
  electronVersion,
  directories: { output: release, buildResources: join(root, 'installer') },
  files: ['dist/**/*', 'package.json', { from: 'node_modules', to: 'node_modules', filter: ['**/*'] }],
  asar: true,
  asarUnpack: ['**/*.node'],
  npmRebuild: false,
  publish: null,
  // Everything that the shop does not need is turned off inside the program itself (ELE-14).
  electronFuses: {
    runAsNode: false,
    enableCookieEncryption: true,
    enableNodeOptionsEnvironmentVariable: false,
    enableNodeCliInspectArguments: false,
    enableEmbeddedAsarIntegrityValidation: true,
    onlyLoadAppFromAsar: true,
    grantFileProtocolExtraPrivileges: false,
  },
  win: {
    target: [{ target: 'nsis', arch: 'x64' }],
    icon: join(root, 'installer/icon.ico'),
    forceCodeSigning: isSigned,
  },
  nsis: {
    oneClick: false,
    // Only an administrator can change the installed program. The till then runs as a normal Windows user (ELE-17).
    perMachine: true,
    allowElevation: true,
    allowToChangeInstallationDirectory: false,
    // The orders of the shop stay on the PC when the program is removed.
    deleteAppDataOnUninstall: false,
    include: join(root, 'installer/checkShift.nsh'),
    artifactName: 'Ruby-Licious-POS-Setup-${version}.${ext}',
  },
  linux: { target: 'dir', category: 'Office' },
};

rmSync(release, { recursive: true, force: true });
stageApp(staged, target, version);
const targets = target === 'win32' ? Platform.WINDOWS.createTarget('nsis') : Platform.LINUX.createTarget('dir');
const made = await build({ targets, config, projectDir: staged });
rmSync(staged, { recursive: true, force: true });

const program = target === 'win32' ? 'win-unpacked/Ruby Licious POS.exe' : 'linux-unpacked/ruby-licious-pos';
await checkFuses(join(release, program));
if (target === 'win32') writeRecord(made.filter((path) => path.endsWith('.exe')));

/** What was released, from which code, and the checksum of the file (REL-04). */
function writeRecord(installers: readonly string[]): void {
  const git = (...words: string[]): string => execFileSync('git', words, { cwd: root, encoding: 'utf8' }).trim();
  const record = {
    version,
    commit: git('rev-parse', 'HEAD'),
    isCodeUnchanged: git('status', '--porcelain') === '',
    isSigned,
    electron: electronVersion,
    files: installers.map((path) => ({
      name: basename(path),
      sha256: createHash('sha256').update(readFileSync(path)).digest('hex'),
    })),
  };
  writeFileSync(join(release, 'release.json'), `${JSON.stringify(record, null, 2)}\n`);
  process.stdout.write(`${JSON.stringify(record, null, 2)}\n`);
  if (!isSigned) process.stdout.write('This installer is NOT signed. Windows will warn about it.\n');
}
