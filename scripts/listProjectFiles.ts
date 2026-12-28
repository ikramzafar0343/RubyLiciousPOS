import { readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const ignoredFolders = new Set(['node_modules', '.git', 'dist', 'out', '.next', 'coverage']);

/** Every project file as a forward-slash path relative to the root. */
export function listProjectFiles(root: string): string[] {
  const files: string[] = [];
  const pending = [root];
  while (pending.length > 0) {
    const folder = pending.pop() as string;
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      const path = join(folder, entry.name);
      if (entry.isDirectory()) {
        if (!ignoredFolders.has(entry.name)) pending.push(path);
      } else {
        files.push(relative(root, path).split(sep).join('/'));
      }
    }
  }
  return files.sort();
}

export function reportProblems(checkName: string, problems: string[]): void {
  if (problems.length === 0) {
    console.log(`${checkName}: passed`);
    return;
  }
  console.error(`${checkName}: failed\n${problems.map((line) => `  ${line}`).join('\n')}`);
  process.exitCode = 1;
}
