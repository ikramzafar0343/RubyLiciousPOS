'use client';

import type { ReactElement } from 'react';
import type { OrderView } from '@ruby/desktop-backend/bridge';
import { Dialog } from '@ruby/design';
import { useRead } from '@/shared/counter/useRead';
import { KitchenPaper, ReceiptPaper } from '@/shared/orders/OrderPapers';
import { ProblemMessage } from '@/shared/ui/Message';
import styles from './PapersDialog.module.css';

interface PapersDialogProps {
  readonly order: OrderView;
  readonly onClose: () => void;
}

export function PapersDialog({ order, onClose }: PapersDialogProps): ReactElement {
  const { value, problem, reload } = useRead('readSettings', null);
  return (
    <Dialog title="Receipt and kitchen ticket" onClose={onClose}>
      {problem !== null && <ProblemMessage text={problem} onRetry={() => void reload()} />}
      <div className={styles['papers']}>
        {value && <ReceiptPaper words={value.receipt} order={order} />}
        <KitchenPaper order={order} />
      </div>
      <p className={styles['help']}>Check printer: no printer is connected yet, so nothing is printed.</p>
    </Dialog>
  );
}
