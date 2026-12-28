'use client';

import { useState, type ReactElement } from 'react';
import { createUuidV7, pinLengths } from '@ruby/business-rules';
import { Button, TextField } from '@ruby/design';
import { ask } from '@/shared/counter/bridge';
import { cloudProblemText } from '@/shared/counter/cloudProblem';
import { useSubmit } from '@/shared/counter/useSubmit';
import { digitsOnly } from '@/shared/format/text';
import styles from './Forms.module.css';

export function FirstManagerForm(): ReactElement {
  const [staffId] = useState(() => createUuidV7(new Date()));
  const [name, setName] = useState('');
  const [pin, setPin] = useState('');
  const [again, setAgain] = useState('');
  const isDifferent = again.length === pinLengths.manager && again !== pin;
  const { problem, isBusy, submit } = useSubmit(async () => {
    const answer = await ask('addFirstManager', { staffId, name: name.trim(), pin });
    if (!answer.ok || answer.value.kind === 'saved') return answer;
    return { ok: false, code: answer.value.code, message: cloudProblemText(answer.value), waitSeconds: 0 };
  });

  return (
    <form className={styles['form']} onSubmit={submit}>
      <div>
        <h2 className={styles['title']}>Add the first manager</h2>
        <p className={styles['help']}>A manager can add the other people and approve changes.</p>
      </div>
      <TextField label="Name" maxLength={60} value={name} onChange={setName} />
      <TextField
        label={`New PIN, ${pinLengths.manager} numbers`}
        type="password"
        inputMode="numeric"
        value={pin}
        onChange={(typed) => setPin(digitsOnly(typed, pinLengths.manager))}
      />
      <TextField
        label="The same PIN again"
        type="password"
        inputMode="numeric"
        value={again}
        onChange={(typed) => setAgain(digitsOnly(typed, pinLengths.manager))}
        problem={isDifferent ? 'The two PINs are different.' : problem}
      />
      <Button
        type="submit"
        look="ink"
        size="large"
        isWide
        disabled={isBusy || name.trim() === '' || pin.length !== pinLengths.manager || again !== pin}
      >
        {isBusy ? 'Saving…' : 'Save manager'}
      </Button>
    </form>
  );
}
