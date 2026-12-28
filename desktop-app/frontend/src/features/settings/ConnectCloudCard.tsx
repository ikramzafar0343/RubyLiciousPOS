'use client';

import { useState, type ReactElement } from 'react';
import { Button, TextField } from '@ruby/design';
import { ask } from '@/shared/counter/bridge';
import { cloudProblemText } from '@/shared/counter/cloudProblem';
import { useSubmit } from '@/shared/counter/useSubmit';
import { useFeedback } from '@/shared/feedback/ToastProvider';
import { Card } from '@/shared/ui/Card';
import styles from './PrinterAndSync.module.css';

/** For a PC that started without a cloud. Everything saved until now is sent after this. */
export function ConnectCloudCard(): ReactElement {
  const [address, setAddress] = useState('https://');
  const [code, setCode] = useState('');
  const { say } = useFeedback();
  const { problem, isBusy, submit } = useSubmit(
    async () => {
      const answer = await ask('connectLater', { address, code });
      if (!answer.ok || answer.value.kind === 'upToDate') return answer;
      return { ok: false, code: answer.value.code, message: cloudProblemText(answer.value), waitSeconds: 0 };
    },
    () => say('Connected. Your orders are being sent now'),
  );
  return (
    <Card
      title="Connect a cloud"
      subtitle="This PC works alone. When you have a cloud, its staff, orders and shifts are sent there."
    >
      <form className={styles['codeForm']} onSubmit={submit}>
        <TextField label="Cloud address" type="url" maxLength={200} value={address} onChange={setAddress} />
        <TextField label="Setup code" maxLength={40} value={code} onChange={setCode} problem={problem} />
        <Button type="submit" look="ink" size="medium" disabled={isBusy || code.trim() === ''}>
          {isBusy ? 'Connecting…' : 'Connect'}
        </Button>
      </form>
    </Card>
  );
}
