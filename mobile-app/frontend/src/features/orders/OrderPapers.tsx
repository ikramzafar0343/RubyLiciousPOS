'use client';

import type { ReactElement } from 'react';
import { calculateLineTotal, formatRupees } from '@ruby/business-rules';
import { Dialog } from '@ruby/design';
import type { OrderView } from '@ruby/mobile-backend/bridge';
import { receiptWords } from '@ruby/mobile-backend/receipt-words';
import { dayOf, lineText, paymentLook, timeOf, typeAndPlace } from '@ruby/orders';
import { PrintButtons } from '@/shared/printing/PrintButtons';
import styles from './OrderPapers.module.css';

interface OrderPapersProps {
  readonly order: OrderView;
  readonly onClose: () => void;
}

const paymentWords = {
  paid: 'Paid',
  unpaid: 'Unpaid',
  partlyPaid: 'Partly paid',
  refunded: 'Refunded',
  notCharged: 'Not charged',
} as const;

/** The receipt as the customer gets it, and the buttons that print it. */
export function OrderPapers({ order, onClose }: OrderPapersProps): ReactElement {
  const warning = warningOf(order);
  return (
    <Dialog title={`Receipt ${order.orderNumber}`} onClose={onClose}>
      <section aria-label="Receipt" className={styles['paper']}>
        <img src="/logo.webp" alt="" className={styles['logo']} />
        <p className={styles['name']}>{receiptWords.name}</p>
        <p className={styles['about']}>
          {receiptWords.tagline}
          <br />
          {receiptWords.phone}
        </p>
        {warning !== null && <p className={styles['banner']}>{warning}</p>}
        <div className={styles['head']}>
          <b>{order.orderNumber}</b>
          <span className={styles['type']}>
            {typeAndPlace(order)}
            <br />
            {dayOf(order.createdAt)}, {timeOf(order.createdAt)}
          </span>
        </div>
        <div className={styles['lines']}>
          {order.lines.map((line) => (
            <div key={line.lineId} className={styles['line']}>
              <span className={styles['lineText']}>{lineText(line)}</span>
              <span>{formatRupees(calculateLineTotal(line)).replace('Rs ', '')}</span>
            </div>
          ))}
        </div>
        <div className={styles['total']}>
          <span>Total</span>
          <span>{formatRupees(order.totalPaisa)}</span>
        </div>
        <p className={styles['payment']}>{paymentWords[paymentLook(order)]}</p>
        <p className={styles['foot']}>
          {receiptWords.message}
          <br />
          {receiptWords.instagram}
        </p>
      </section>
      <PrintButtons order={order} />
    </Dialog>
  );
}

/** A paper for an order that is not paid must not look like a receipt (PRN-24). */
function warningOf(order: OrderView): string | null {
  if (order.stage === 'cancelled') return 'CANCELLED: NOT A RECEIPT';
  return order.keptPaisa < order.totalPaisa ? 'UNPAID: NOT A RECEIPT' : null;
}
