import { readFileSync } from 'node:fs';
import { listProjectFiles, reportProblems } from './listProjectFiles.ts';

const secretPatterns: ReadonlyArray<readonly [string, RegExp]> = [
  ['private key', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ['database address with password', /postgres(?:ql)?:\/\/[^\s:/]+:[^\s@]+@/i],
  ['access token', /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|sk_live_[A-Za-z0-9]{16,}|AKIA[A-Z0-9]{16})\b/],
  ['hard-coded secret', /\b(?:password|secret|token|apiKey)\s*[:=]\s*['"][^'"\s]{12,}['"]/i],
];
const textFiles = /\.(ts|tsx|js|mjs|cjs|json|ya?ml|sql|md|css|html|env.*)$|(^|\/)\.env/;

const problems = listProjectFiles(process.cwd()).flatMap((file) => {
  if (/(^|\/)\.env(\.|$)/.test(file) && !file.endsWith('.env.example')) {
    return [`${file} must not be in the project`];
  }
  if (!textFiles.test(file)) return [];
  const text = readFileSync(file, 'utf8');
  return secretPatterns.filter(([, pattern]) => pattern.test(text)).map(([name]) => `${file} contains a ${name}`);
});

reportProblems('Secrets', problems);
