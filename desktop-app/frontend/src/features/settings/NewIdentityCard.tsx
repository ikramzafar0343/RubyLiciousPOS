'use client';

import { useState, type ReactElement } from 'react';
import { Button, TextField } from '@ruby/design';
import { ask } from '@/shared/counter/bridge';
import { cloudProblemText } from '@/shared/counter/cloudProblem';
import { useSubmit } from '@/shared/counter/useSubmit';
import { useFeedback } from '@/shared/feedback/ToastProvider';
import { Card } from '@/shared/ui/Card';
import styles from './PrinterAndSync.module.css';

/** After a backup was put back on another PC, a setup code connects it to the cloud again. */
export function NewIdentityCard(): ReactElement {
  const [code, setCode] = useState('');
  const { say } = useFeedback();
  const { problem, isBusy, submit } = useSubmit(
    async () => {
      const answer = await ask('registerWithCode', { code });
      if (!answer.ok || answer.value.kind === 'upToDate') return answer;
      return { ok: false, code: answer.value.code, message: cloudProblemText(answer.value), waitSeconds: 0 };
    },
    () => say('This PC is connected again'),
  );
  return (
    <Card title="Connect this PC again" subtitle="A backup was put back here. You can sell, but nothing is synced yet.">
      <form className={styles['codeForm']} onSubmit={submit}>
        <TextField label="New setup code" maxLength={40} value={code} onChange={setCode} problem={problem} />
        <Button type="submit" look="ink" size="medium" disabled={isBusy || code.trim() === ''}>
          {isBusy ? 'Connecting…' : 'Connect'}
        </Button>
      </form>
    </Card>
  );
}
