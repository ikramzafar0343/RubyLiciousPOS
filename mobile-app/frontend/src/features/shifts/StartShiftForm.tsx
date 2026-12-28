'use client';

import { useState, type ReactElement } from 'react';
import { createUuidV7, rupees } from '@ruby/business-rules';
import { Button, TextField } from '@ruby/design';
import { digitsOnly } from '@ruby/orders';
import styles from '@/features/login/Welcome.module.css';
import { ask } from '@/shared/phone/bridge';
import { useStaff } from '@/shared/phone/PhoneProvider';
import { useSubmit } from '@/shared/phone/useSubmit';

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
        <p className={styles['help']}>{name}, count the cash you keep with this phone before the first order.</p>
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
      <div className={styles['steps']}>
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
