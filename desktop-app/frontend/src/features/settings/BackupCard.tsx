'use client';

import { useState, type ReactElement } from 'react';
import type { BackupStatus } from '@ruby/desktop-backend/bridge';
import { Button } from '@ruby/design';
import { ask } from '@/shared/counter/bridge';
import { useStatus } from '@/shared/counter/CounterProvider';
import { useFeedback } from '@/shared/feedback/ToastProvider';
import { dayOf, timeOf } from '@/shared/format/dates';
import { Card } from '@/shared/ui/Card';
import styles from './PrinterAndSync.module.css';

/** Shows when the last checked copy was made, and lets a manager make one now. */
export function BackupCard(): ReactElement | null {
  const { backup } = useStatus();
  const { warn } = useFeedback();
  const [isBusy, setIsBusy] = useState(false);
  if (!backup) return null;

  const run = async (work: () => ReturnType<typeof ask<'makeBackup' | 'chooseBackupFolder'>>): Promise<void> => {
    setIsBusy(true);
    const answer = await work();
    setIsBusy(false);
    if (!answer.ok) warn(answer.message);
  };
  const isOff = isBusy || backup.isRunning;
  const warning = warningOf(backup);
  return (
    <Card title="Backups" subtitle="Made after every shift and once a day.">
      <p className={styles['fact']}>
        {backup.lastAt === null
          ? 'No backup was made yet.'
          : `Last checked backup: ${dayOf(backup.lastAt)}, ${timeOf(backup.lastAt)}`}
      </p>
      <p className={styles['fact']}>
        {backup.secondFolder === null ? 'No second copy' : `Second copy in ${backup.secondFolder}`}
      </p>
      {warning !== null && (
        <p role="alert" className={styles['warning']}>
          {warning}
        </p>
      )}
      <div className={styles['buttons']}>
        <Button look="ink" size="medium" disabled={isOff} onClick={() => void run(() => ask('makeBackup', null))}>
          {isOff ? 'Making a backup…' : 'Back up now'}
        </Button>
        <Button
          size="medium"
          disabled={isOff}
          onClick={() => void run(() => ask('chooseBackupFolder', { isWanted: true }))}
        >
          Choose a folder on another disk
        </Button>
        {backup.secondFolder !== null && (
          <Button
            look="plain"
            size="medium"
            disabled={isOff}
            onClick={() => void run(() => ask('chooseBackupFolder', { isWanted: false }))}
          >
            Stop the second copy
          </Button>
        )}
      </div>
    </Card>
  );
}

function warningOf({ problem, secondFolder, secondCopy }: BackupStatus): string | null {
  if (problem !== null) {
    return `The last backup did not work (${problem}). The older ones are still there. Tell your support person.`;
  }
  if (secondFolder === null)
    return 'If this disk breaks, its backups are lost too. Choose a USB disk for a second copy.';
  if (secondCopy === 'failed') return 'The second copy did not work. Check that the other disk is plugged in.';
  if (secondCopy === 'sameDisk') return 'This folder is on the same disk as the orders. Choose another disk.';
  return null;
}
