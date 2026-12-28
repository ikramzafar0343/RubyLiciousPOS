'use client';

import { useState, type ReactElement } from 'react';
import type { ReceiptWords } from '@ruby/mobile-backend/bridge';
import { Button, TextField } from '@ruby/design';
import { ask } from '@/shared/phone/bridge';
import { useSubmit } from '@/shared/phone/useSubmit';
import { useFeedback } from '@/shared/feedback/ToastProvider';
import { ReceiptPaper } from '@/shared/orders/ReceiptPaper';
import { Card } from '@/shared/ui/Card';
import styles from './ReceiptWordsForm.module.css';

const fields = [
  ['name', 'Restaurant name', 40],
  ['tagline', 'Tagline', 60],
  ['address', 'Address', 120],
  ['phone', 'Phone', 40],
  ['instagram', 'Instagram', 40],
  ['message', 'Message at the bottom', 60],
] as const;

interface ReceiptWordsFormProps {
  readonly saved: ReceiptWords;
  readonly onSaved: () => Promise<void>;
}

export function ReceiptWordsForm({ saved, onSaved }: ReceiptWordsFormProps): ReactElement {
  const { say } = useFeedback();
  const [words, setWords] = useState(saved);
  const isChanged = fields.some(([key]) => words[key].trim() !== saved[key]);
  const { problem, isBusy, submit } = useSubmit(
    () =>
      ask('saveReceiptWords', {
        name: words.name.trim(),
        tagline: words.tagline.trim(),
        address: words.address.trim(),
        phone: words.phone.trim(),
        instagram: words.instagram.trim(),
        message: words.message.trim(),
      }),
    () => {
      say('Receipt updated');
      void onSaved();
    },
  );
  return (
    <>
      <Card title="What the receipt says">
        <p className={styles['help']}>These words are only for the receipts of this phone.</p>
        <form className={styles['form']} onSubmit={submit}>
          {fields.map(([key, label, limit]) => (
            <TextField
              key={key}
              label={label}
              maxLength={limit}
              value={words[key]}
              onChange={(typed) => setWords({ ...words, [key]: typed })}
            />
          ))}
          {problem !== null && (
            <p role="alert" className={styles['problem']}>
              {problem}
            </p>
          )}
          <Button type="submit" look="ink" size="large" disabled={!isChanged || isBusy || words.name.trim() === ''}>
            Save receipt
          </Button>
        </form>
      </Card>
      <div className={styles['preview']}>
        <ReceiptPaper words={words} order={null} />
      </div>
    </>
  );
}
