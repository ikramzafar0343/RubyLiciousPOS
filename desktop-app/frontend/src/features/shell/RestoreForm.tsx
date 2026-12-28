'use client';

import { useState, type ReactElement } from 'react';
import type { BackupPreview } from '@ruby/desktop-backend/bridge';
import { pinLengths } from '@ruby/business-rules';
import { Button, PinPad } from '@ruby/design';
import { PeoplePicker } from '@/shared/approval/PeoplePicker';
import { usePinWait } from '@/shared/approval/usePinWait';
import { ask } from '@/shared/counter/bridge';
import { useRead } from '@/shared/counter/useRead';
import { useSubmit } from '@/shared/counter/useSubmit';
import { dayOf, timeOf } from '@/shared/format/dates';
import { countText } from '@/shared/format/text';
import styles from './Forms.module.css';

const momentOf = (instant: string): string => `${dayOf(instant)}, ${timeOf(instant)}`;

interface RestoreFormProps {
  /** Shown only on a new PC, which can also be set up without a backup. */
  readonly onBack?: () => void;
}

/** Puts a backup back on a new PC, or on one whose saved data cannot be read. */
export function RestoreForm({ onBack }: RestoreFormProps): ReactElement {
  const [preview, setPreview] = useState<BackupPreview | null>(null);
  const [choice, setChoice] = useState<string | null | undefined>(undefined);
  const { value: backups } = useRead('listBackups', null);
  // The newest backup is chosen until the person picks another one. Null is a file on another disk.
  const name = choice === undefined ? (backups?.[0]?.name ?? null) : choice;
  const { problem, isBusy, submit } = useSubmit(() => ask('openBackup', { name }), setPreview);

  if (preview) return <ApproveRestore preview={preview} onBack={() => setPreview(null)} />;
  return (
    <form className={styles['form']} onSubmit={submit}>
      <div>
        <h2 className={styles['title']}>Put back a backup</h2>
        <p className={styles['help']}>Choose the newest backup. After this, do not use the old PC any more.</p>
      </div>
      <div role="group" aria-label="Backups" className={styles['choices']}>
        {backups?.slice(0, 4).map((backup) => (
          <Button
            key={backup.name}
            isWide
            look={name === backup.name ? 'ink' : 'outline'}
            size="medium"
            aria-pressed={name === backup.name}
            onClick={() => setChoice(backup.name)}
          >
            {momentOf(backup.madeAt.toISOString())}
          </Button>
        ))}
        <Button
          isWide
          look={name === null ? 'ink' : 'outline'}
          size="medium"
          aria-pressed={name === null}
          onClick={() => setChoice(null)}
        >
          A file on another disk
        </Button>
      </div>
      {problem !== null && (
        <p role="alert" className={styles['problem']}>
          {problem}
        </p>
      )}
      <Button type="submit" look="ink" size="large" isWide disabled={isBusy}>
        {isBusy ? 'Checking the backup…' : 'Open this backup'}
      </Button>
      {onBack && (
        <Button look="plain" onClick={onBack}>
          Back to the setup
        </Button>
      )}
    </form>
  );
}

interface ApproveRestoreProps {
  readonly preview: BackupPreview;
  readonly onBack: () => void;
}

function ApproveRestore({ preview, onBack }: ApproveRestoreProps): ReactElement {
  const { managers, orders, lastOrderAt, restaurantName, numberSeries } = preview;
  const [chosenId, setChosenId] = useState(managers[0]?.staffId ?? '');
  const [problem, setProblem] = useState<string | null>(null);
  const wait = usePinWait();
  const approve = async (pin: string): Promise<void> => {
    const answer = await ask('restoreBackup', { staffId: chosenId, pin });
    setProblem(answer.ok ? null : answer.message);
    if (answer.ok && answer.value.kind !== 'signedIn') {
      wait.wrongPin(answer.value.waitSeconds, 'Wrong PIN. Try again.');
    }
  };
  const last = lastOrderAt === null ? 'no order yet' : `the last on ${momentOf(lastOrderAt)}`;
  return (
    <div className={styles['form']}>
      <div>
        <h2 className={styles['title']}>Is this the right backup?</h2>
        <p className={styles['help']}>
          {restaurantName ?? 'Restaurant'}, counter {numberSeries}, {countText(orders, 'order', 'orders')}, {last}. A
          manager must enter the PIN.
        </p>
      </div>
      <div>
        <PeoplePicker
          people={managers}
          chosenId={chosenId}
          onChoose={(staffId) => {
            setChosenId(staffId);
            wait.clear();
          }}
        />
        <PinPad
          key={chosenId}
          length={pinLengths.manager}
          onPin={approve}
          message={problem ?? wait.message}
          isStopped={wait.isWaiting}
        />
      </div>
      <Button look="plain" onClick={onBack}>
        Choose another backup
      </Button>
    </div>
  );
}
