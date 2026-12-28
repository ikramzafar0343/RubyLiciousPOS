import { parentPort, workerData } from 'node:worker_threads';
import { makeBackup, type BackupJob } from './makeBackup.ts';

/** The thread that makes one backup. Selling goes on in the main thread. */
try {
  parentPort?.postMessage({ result: await makeBackup(workerData as BackupJob) });
} catch (error) {
  const code = error instanceof Error && 'code' in error ? String(error.code) : 'backupFailed';
  parentPort?.postMessage({ code });
}
