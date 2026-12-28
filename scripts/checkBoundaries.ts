import { readFileSync } from 'node:fs';
import { listProjectFiles, reportProblems } from './listProjectFiles.ts';

/** Shared code runs on the PC, phone and cloud, so it may use none of their tools. */
const forbiddenInShared =
  /^(node:|electron|react|next|fastify|pg$|better-sqlite3|@ruby\/desktop|@ruby\/mobile|@ruby\/cloud)/;
const forbiddenGlobals = /\b(window|document|localStorage|indexedDB|process|Buffer)\s*[.[]/;
/** Business decisions of the cloud know nothing about HTTP or SQL. */
const forbiddenInDomain = /^(node:|fastify|pg$|ajv)|\/(application|http|infrastructure|platform)\//;
const importPattern = /(?:from\s+|import\s+|import\(\s*)['"]([^'"]+)['"]/g;

const problems: string[] = [];

for (const file of listProjectFiles(process.cwd())) {
  if (!/\.tsx?$/.test(file)) continue;
  const text = readFileSync(file, 'utf8');
  const imports = [...text.matchAll(importPattern)].map((match) => match[1] as string);
  const isTest = /\.test\.tsx?$/.test(file) || file.startsWith('shared/test-helpers/');
  const isPureShared = /^shared\/(business-rules|contracts|orders|receipt|sync)\//.test(file) && !isTest;

  if (isPureShared) {
    for (const name of imports.filter((entry) => forbiddenInShared.test(entry))) {
      problems.push(`${file} imports ${name}, which shared code may not use`);
    }
    if (forbiddenGlobals.test(text)) problems.push(`${file} uses a browser or Node global`);
  }

  if (/^cloud\/backend\/src\/features\/[^/]+\/domain\//.test(file) && !isTest) {
    for (const name of imports.filter((entry) => forbiddenInDomain.test(entry))) {
      problems.push(`${file} imports ${name}, which domain code may not use`);
    }
  }

  // `tests` is one package. Everywhere else a package is two folders deep.
  const area = file.startsWith('tests/') ? 'tests' : file.split('/').slice(0, 2).join('/');
  for (const name of imports.filter((entry) => entry.startsWith('.'))) {
    const target = new URL(name, `file:///${file}`).pathname.slice(1);
    if (!target.startsWith(`${area}/`) && !file.startsWith('scripts/')) {
      problems.push(`${file} reaches into ${target}. Import its package name instead`);
    }
  }
}

reportProblems('Import boundaries', problems);
