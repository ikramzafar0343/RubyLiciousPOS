'use client';

import { useState, type ReactElement } from 'react';
import { Button, TextField } from '@ruby/design';
import { ask } from '@/shared/counter/bridge';
import { cloudProblemText } from '@/shared/counter/cloudProblem';
import { useSubmit } from '@/shared/counter/useSubmit';
import styles from './Forms.module.css';

/** Connects a new PC to the restaurant with a code that works once. */
export function SetupForm({ onBack }: { readonly onBack: () => void }): ReactElement {
  const [address, setAddress] = useState('https://');
  const [code, setCode] = useState('');
  const { problem, isBusy, submit } = useSubmit(async () => {
    const answer = await ask('setUp', { address, code });
    if (!answer.ok || answer.value.kind === 'ready') return answer;
    return { ok: false, code: answer.value.code, message: cloudProblemText(answer.value), waitSeconds: 0 };
  });

  return (
    <form className={styles['form']} onSubmit={submit}>
      <div>
        <h2 className={styles['title']}>Connect this PC</h2>
        <p className={styles['help']}>You need the internet and a setup code. This is done once.</p>
      </div>
      <TextField label="Cloud address" type="url" maxLength={200} value={address} onChange={setAddress} />
      <TextField label="Setup code" maxLength={40} value={code} onChange={setCode} problem={problem} />
      <Button type="submit" look="ink" size="large" isWide disabled={isBusy || code.trim() === ''}>
        {isBusy ? 'Connecting…' : 'Connect this PC'}
      </Button>
      <Button look="plain" onClick={onBack}>
        Back
      </Button>
    </form>
  );
}
