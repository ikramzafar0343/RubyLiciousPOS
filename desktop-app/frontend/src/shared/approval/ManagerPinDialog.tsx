'use client';

import { useState, type ReactElement } from 'react';
import { pinLengths } from '@ruby/business-rules';
import type { ManagerProof } from '@ruby/contracts';
import { Button, Dialog, Icon, PinPad } from '@ruby/design';
import { useStatus } from '@/shared/counter/CounterProvider';
import { PeoplePicker } from './PeoplePicker';
import { usePinWait } from './usePinWait';
import styles from './ManagerPinDialog.module.css';

export interface PinOutcome {
  readonly isDone: boolean;
  readonly waitSeconds: number;
}

interface ManagerPinDialogProps {
  /** The step in words, such as "Delete order D1-045". */
  readonly what: string;
  readonly onSend: (proof: ManagerProof) => Promise<PinOutcome>;
  readonly onCancel: () => void;
}

export function ManagerPinDialog({ what, onSend, onCancel }: ManagerPinDialogProps): ReactElement {
  const { people, staff } = useStatus();
  const managers = people.filter((person) => person.role === 'manager');
  const [managerId, setManagerId] = useState(
    managers.find((person) => person.staffId === staff?.staffId)?.staffId ?? managers[0]?.staffId ?? '',
  );
  const wait = usePinWait();

  const send = async (pin: string): Promise<void> => {
    const outcome = await onSend({ staffId: managerId, pin });
    if (!outcome.isDone) wait.wrongPin(outcome.waitSeconds, 'That is not the right manager PIN.');
  };

  return (
    <Dialog title="Manager approval" onClose={onCancel} heading={false}>
      <div className={styles['box']}>
        <span className={styles['lock']}>
          <Icon name="lock" size={28} />
        </span>
        <h2 className={styles['title']}>Manager PIN needed</h2>
        <p className={styles['what']}>{what}</p>
        {managers.length > 1 && <PeoplePicker people={managers} chosenId={managerId} onChoose={setManagerId} />}
        <PinPad
          key={managerId}
          length={pinLengths.manager}
          onPin={send}
          message={wait.message}
          isStopped={wait.isWaiting}
          isCompact
        />
        <div className={styles['back']}>
          <Button size="medium" isWide onClick={onCancel}>
            Go back
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
