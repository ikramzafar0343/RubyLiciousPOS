import { readFileSync } from 'node:fs';
import { listProjectFiles, reportProblems } from './listProjectFiles.ts';

const maximumLines = 300;
const checkedTypes = /\.(ts|tsx|mts|cts|js|mjs|cjs|css|sql|json|ya?ml)$/;

const problems = listProjectFiles(process.cwd())
  .filter((file) => checkedTypes.test(file) && file !== 'pnpm-lock.yaml')
  .flatMap((file) => {
    const text = readFileSync(file, 'utf8');
    const lines = text.split('\n').length - (text.endsWith('\n') ? 1 : 0);
    return lines > maximumLines ? [`${file} has ${lines} lines, limit ${maximumLines}`] : [];
  });

reportProblems('File length', problems);
