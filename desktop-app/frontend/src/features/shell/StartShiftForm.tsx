'use client';

import { useState, type ReactElement } from 'react';
import { createUuidV7, rupees } from '@ruby/business-rules';
import { Button, TextField } from '@ruby/design';
import { ask } from '@/shared/counter/bridge';
import { useStaff } from '@/shared/counter/CounterProvider';
import { digitsOnly } from '@/shared/format/text';
import { useSubmit } from '@/shared/counter/useSubmit';
import styles from './Forms.module.css';

export function StartShiftForm(): ReactElement {
  const { name } = useStaff();
  const [cash, setCash] = useState('');
  const [shiftId] = useState(() => createUuidV7(new Date()));
  const { problem, isBusy, submit } = useSubmit(() =>
    ask('startShift', { shiftId, openingPaisa: rupees(Number(cash)) }),
  );

  return (
    <form className={styles['form']} onSubmit={submit}>
      <div>
        <h2 className={styles['title']}>Start the shift</h2>
        <p className={styles['help']}>{name}, count the cash in the drawer before the first order.</p>
      </div>
      <TextField
        label="Cash in the drawer, Rs"
        look="big"
        inputMode="numeric"
        placeholder="0"
        value={cash}
        onChange={(typed) => setCash(digitsOnly(typed, 6))}
        problem={problem}
      />
      <div className={styles['buttons']}>
        <Button type="submit" look="ink" size="large" isWide disabled={isBusy || cash === ''}>
          Start shift
        </Button>
        <Button look="plain" onClick={() => void ask('signOut', null)}>
          Someone else is here
        </Button>
      </div>
    </form>
  );
}
