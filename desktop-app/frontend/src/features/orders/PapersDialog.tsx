'use client';

import { useState, type ReactElement } from 'react';
import type { ActionInput, OrderView } from '@ruby/desktop-backend/bridge';
import { Button, Dialog } from '@ruby/design';
import { ask } from '@/shared/counter/bridge';
import { useStatus } from '@/shared/counter/CounterProvider';
import { useRead } from '@/shared/counter/useRead';
import { useFeedback } from '@/shared/feedback/ToastProvider';
import { timeOf } from '@/shared/format/dates';
import { KitchenPaper, ReceiptPaper } from '@/shared/orders/OrderPapers';
import { PapersToCheck } from '@/shared/printing/PapersToCheck';
import { paperName, paperState } from '@/shared/printing/printerText';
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
      <PrintButtons order={order} />
      <PapersToCheck />
    </Dialog>
  );
}

function PrintButtons({ order }: { readonly order: OrderView }): ReactElement {
  const { printer } = useStatus();
  const { warn } = useFeedback();
  const [isBusy, setIsBusy] = useState(false);
  const { value: papers } = useRead('readPapers', { orderId: order.orderId }, printer.changes);
  if (!printer.isChosen) {
    return (
      <p className={styles['help']}>
        No printer is set up, so nothing is printed. A manager can do this in Settings, Printer and sync.
      </p>
    );
  }
  const print = async (document: ActionInput<'printPaper'>['document']): Promise<void> => {
    setIsBusy(true);
    const answer = await ask('printPaper', { orderId: order.orderId, document });
    setIsBusy(false);
    if (!answer.ok) warn(answer.message);
  };
  return (
    <div className={styles['print']}>
      <div className={styles['buttons']}>
        <Button look="ink" size="medium" disabled={isBusy} onClick={() => void print('receipt')}>
          Print the receipt
        </Button>
        {order.stage !== 'cancelled' && (
          <Button size="medium" disabled={isBusy} onClick={() => void print('kitchen_ticket')}>
            Print the kitchen ticket
          </Button>
        )}
      </div>
      <ul role="status" className={styles['states']}>
        {papers?.map((paper) => (
          <li key={paper.printJobId}>
            {paperName({ ...paper, orderNumber: null })}, {timeOf(paper.createdAt)}: <b>{paperState(paper, printer)}</b>
          </li>
        ))}
      </ul>
    </div>
  );
}
