import { Worker } from 'node:worker_threads';
import { DatabaseError } from '@ruby/desktop-database';
import type { BackupJob, BackupResult } from './makeBackup.ts';

/** In the packed app the worker is a file next to the main script. */
const workerFile = new URL(
  import.meta.url.endsWith('.ts') ? './backupWorker.ts' : './backupWorker.mjs',
  import.meta.url,
);

type Answer = { readonly result: BackupResult } | { readonly code: string };

export function runBackup(job: BackupJob, signal?: AbortSignal): Promise<BackupResult> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(workerFile, { workerData: job });
    const stop = (): void => void worker.terminate();
    signal?.addEventListener('abort', stop);
    worker.once('message', (answer: Answer) => {
      if ('result' in answer) resolve(answer.result);
      else reject(new DatabaseError(answer.code, 'The backup could not be made'));
    });
    worker.once('error', reject);
    worker.once('exit', () => {
      signal?.removeEventListener('abort', stop);
      // Does nothing when the worker has already answered.
      reject(new DatabaseError('backupStopped', 'The backup was stopped'));
    });
  });
}
