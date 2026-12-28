'use client';

import { useState, type ReactElement } from 'react';
import { formatRupees } from '@ruby/business-rules';
import type { OrderView } from '@ruby/desktop-backend/bridge';
import { Button, Dialog, TextField } from '@ruby/design';
import styles from './ReasonDialog.module.css';

interface ReasonDialogProps {
  readonly order: OrderView;
  readonly step: 'cancel' | 'delete';
  readonly onConfirm: (reason: string) => Promise<string | null>;
  readonly onClose: () => void;
}

/** Cancelling and deleting cannot be undone, so they ask first and need a reason (UI-19). */
export function ReasonDialog({ order, step, onConfirm, onClose }: ReasonDialogProps): ReactElement {
  const [reason, setReason] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const isDelete = step === 'delete';
  const confirm = async (): Promise<void> => {
    if (isBusy || reason.trim() === '') return;
    setIsBusy(true);
    setProblem(await onConfirm(reason.trim()));
    setIsBusy(false);
  };
  return (
    <Dialog title={`${isDelete ? 'Delete' : 'Cancel'} ${order.orderNumber}?`} onClose={onClose}>
      <form
        className={styles['form']}
        onSubmit={(event) => {
          event.preventDefault();
          void confirm();
        }}
      >
        <p>
          {isDelete
            ? 'It leaves every list and the dashboard totals. The activity record keeps it.'
            : 'The order stays in the list as cancelled.'}
        </p>
        {order.keptPaisa > 0 && (
          <p className={styles['money']}>Give {formatRupees(order.keptPaisa)} back to the customer.</p>
        )}
        <TextField
          label="Reason"
          placeholder="Customer left"
          maxLength={100}
          autoFocus
          value={reason}
          onChange={setReason}
          problem={problem}
        />
        <div className={styles['buttons']}>
          <Button size="large" isWide onClick={onClose}>
            Keep it
          </Button>
          <Button type="submit" look="danger" size="large" isWide disabled={isBusy || reason.trim() === ''}>
            {isDelete ? 'Yes, delete' : 'Yes, cancel'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
