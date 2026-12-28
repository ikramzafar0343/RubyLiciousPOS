'use client';

import { useState, type ReactElement } from 'react';
import { Button, Dialog, TextField } from '@ruby/design';
import { useApproval } from '@/shared/approval/ApprovalProvider';
import { ask } from '@/shared/counter/bridge';
import { useStatus } from '@/shared/counter/CounterProvider';
import { useRead } from '@/shared/counter/useRead';
import { useSubmit } from '@/shared/counter/useSubmit';
import { useFeedback } from '@/shared/feedback/ToastProvider';
import styles from './OpenDrawer.module.css';

/** Opens the drawer without moving cash. A manager agrees and the reason is saved (PRN-27). */
export function OpenDrawer(): ReactElement | null {
  const { printer } = useStatus();
  const { value } = useRead('readSettings', null);
  const [isOpen, setIsOpen] = useState(false);
  if (!printer.isChosen || value?.printer.opensDrawer !== true) return null;
  return (
    <>
      <Button size="medium" onClick={() => setIsOpen(true)}>
        Open drawer
      </Button>
      {isOpen && <OpenDrawerDialog onClose={() => setIsOpen(false)} />}
    </>
  );
}

function OpenDrawerDialog({ onClose }: { readonly onClose: () => void }): ReactElement {
  const withApproval = useApproval();
  const { say } = useFeedback();
  const [typed, setTyped] = useState('');
  const reason = typed.trim();
  const { problem, isBusy, submit } = useSubmit(
    () => withApproval(`Open the drawer, ${reason}`, (manager) => ask('openDrawer', { reason, manager })),
    () => {
      say('The drawer should open now');
      onClose();
    },
  );
  return (
    <Dialog title="Open the drawer" onClose={onClose}>
      <form className={styles['form']} onSubmit={submit}>
        <TextField label="Why" placeholder="Change for a customer" maxLength={60} value={typed} onChange={setTyped} />
        {problem !== null && (
          <p role="alert" className={styles['problem']}>
            {problem}
          </p>
        )}
        <Button type="submit" look="ink" size="large" disabled={isBusy || reason === ''}>
          Open the drawer
        </Button>
      </form>
    </Dialog>
  );
}
