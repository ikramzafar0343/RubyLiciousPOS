'use client';

import type { ReactElement } from 'react';
import { Dialog } from '@ruby/design';
import type { OrderView } from '@ruby/mobile-backend/bridge';
import { useRead } from '@/shared/phone/useRead';
import { PrintButtons } from '@/shared/printing/PrintButtons';
import { ReceiptPaper } from '@/shared/orders/ReceiptPaper';
import { LoadingMessage, ProblemMessage } from '@/shared/ui/Message';

interface OrderPapersProps {
  readonly order: OrderView;
  readonly onClose: () => void;
}

/** The receipt as the customer gets it, and the buttons that print it. */
export function OrderPapers({ order, onClose }: OrderPapersProps): ReactElement {
  const { value: words, problem, reload } = useRead('readReceiptWords', null);
  return (
    <Dialog title={`Receipt ${order.orderNumber}`} onClose={onClose}>
      {problem !== null && <ProblemMessage text={problem} onRetry={() => void reload()} />}
      {!words && problem === null && <LoadingMessage />}
      {words && <ReceiptPaper words={words} order={order} />}
      <PrintButtons order={order} />
    </Dialog>
  );
}
