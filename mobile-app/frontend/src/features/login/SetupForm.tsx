'use client';

import { useState, type ReactElement } from 'react';
import { Button, TextField } from '@ruby/design';
import { ask } from '@/shared/phone/bridge';
import { useSubmit } from '@/shared/phone/useSubmit';
import styles from './Welcome.module.css';

const problems: Readonly<Record<string, string>> = {
  setupCodeInvalid: 'This setup code is not valid any more. Ask for a new one.',
  tooManyRequests: 'Too many tries. Wait a little and try again.',
};

/** Connects a new phone to the restaurant with a code that works once. */
export function SetupForm(): ReactElement {
  const [code, setCode] = useState('');
  const { problem, isBusy, submit } = useSubmit(async () => {
    // Asked here because Chrome says yes more easily after a tap (PWA-10).
    await navigator.storage.persist().catch(() => false);
    const answer = await ask('setUp', { code });
    if (!answer.ok || answer.value.kind === 'ready') return answer;
    const text =
      answer.value.kind === 'unknown'
        ? 'No clear answer from the cloud. Check the internet and try again.'
        : (problems[answer.value.code] ?? `The cloud did not accept this (${answer.value.code}).`);
    return { ok: false, code: answer.value.code, message: text, waitSeconds: 0 };
  });
  return (
    <form className={styles['form']} onSubmit={submit}>
      <h2 className={styles['title']}>Set up this phone</h2>
      <p className={styles['help']}>
        You need the internet and a setup code from a manager. This is done once. Use a phone with a screen lock.
      </p>
      <TextField
        label="Setup code"
        autoCapitalize="characters"
        spellCheck={false}
        maxLength={40}
        value={code}
        onChange={setCode}
        problem={problem}
      />
      <Button type="submit" look="ink" size="large" isWide disabled={isBusy || code.trim() === ''}>
        {isBusy ? 'Connecting…' : 'Connect this phone'}
      </Button>
      <p className={styles['help']}>
        Orders are kept in Chrome on this phone until they sync. Removing the app or clearing the data of Chrome deletes
        orders that are not synced yet. Locking the phone never does.
      </p>
    </form>
  );
}
