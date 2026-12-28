'use client';

import type { ReactElement } from 'react';
import { Button } from '@ruby/design';
import type { OrderView } from '@ruby/mobile-backend/bridge';
import { goTo } from '@/shared/navigation/useView';
import { useStatus } from '@/shared/phone/PhoneProvider';
import { useRead } from '@/shared/phone/useRead';
import { PaperList } from './PaperList';
import { usePrinter } from './PrinterProvider';
import styles from './Printing.module.css';

interface PrintButtonsProps {
  readonly order: Pick<OrderView, 'orderId' | 'stage'>;
  readonly isOnDark?: boolean;
}

/** Prints the papers of one order. The order is already saved, whatever the printer does (PWA-25). */
export function PrintButtons({ order, isOnDark = false }: PrintButtonsProps): ReactElement {
  const { state, problem, isPrinting, print } = usePrinter();
  const { printer } = useStatus();
  const { orderId } = order;
  const prints = useRead('readPrints', { orderId }, `${String(isPrinting)} ${printer.toCheck}`);
  if (state !== 'chosen') {
    return (
      <div className={styles['none']}>
        <p>No printer is connected to this phone, so nothing is printed.</p>
        <Button look="plain" onClick={() => goTo('phone')}>
          <span className={styles['link']}>Printer settings</span>
        </Button>
      </div>
    );
  }
  const isChecking = prints.value?.some((paper) => paper.state === 'unknown') ?? false;
  return (
    <div className={styles['box']}>
      <div className={styles['buttons']}>
        <Button
          look={isOnDark ? 'outline' : 'ink'}
          size="medium"
          isWide
          disabled={isPrinting || isChecking}
          onClick={() => void print('receipt', orderId)}
        >
          Print receipt
        </Button>
        {order.stage !== 'cancelled' && (
          <Button
            size="medium"
            isWide
            disabled={isPrinting || isChecking}
            onClick={() => void print('kitchen_ticket', orderId)}
          >
            Kitchen ticket
          </Button>
        )}
      </div>
      {problem !== null && (
        <p role="alert" className={isOnDark ? styles['problemOnDark'] : styles['problem']}>
          Check printer. {problem}
        </p>
      )}
      <PaperList papers={prints.value ?? []} />
    </div>
  );
}
