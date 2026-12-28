import type { ReactElement } from 'react';
import { calculateLineTotal, formatRupees } from '@ruby/business-rules';
import type { OrderView, ReceiptWords } from '@ruby/mobile-backend/bridge';
import { dayOf, lineText, paymentLook, timeOf, typeAndPlace } from '@ruby/orders';
import styles from './ReceiptPaper.module.css';

const paymentWords = {
  paid: 'Paid',
  unpaid: 'Unpaid',
  partlyPaid: 'Partly paid',
  refunded: 'Refunded',
  notCharged: 'Not charged',
} as const;

interface ReceiptPaperProps {
  readonly words: ReceiptWords;
  /** Without an order only the fixed words are shown, for the preview in the settings. */
  readonly order: OrderView | null;
}

export function ReceiptPaper({ words, order }: ReceiptPaperProps): ReactElement {
  const warning = order && warningOf(order);
  return (
    <section aria-label="Receipt" className={styles['paper']}>
      <img src="/logo.webp" alt="" className={styles['logo']} />
      <p className={styles['name']}>{words.name}</p>
      <p className={styles['about']}>
        {[words.tagline, words.address, words.phone]
          .filter((text) => text !== '')
          .map((text) => (
            <span key={text} className={styles['aboutLine']}>
              {text}
            </span>
          ))}
      </p>
      {warning !== null && <p className={styles['banner']}>{warning}</p>}
      {order ? (
        <ReceiptOrder order={order} />
      ) : (
        <p className={styles['noOrder']}>The order number, items and total are printed here.</p>
      )}
      <p className={styles['foot']}>
        {words.message}
        <br />
        {words.instagram}
      </p>
    </section>
  );
}

/** A paper for an order that is not paid must not look like a receipt (PRN-24). */
function warningOf(order: OrderView): string | null {
  if (order.stage === 'cancelled') return 'CANCELLED: NOT A RECEIPT';
  return order.keptPaisa < order.totalPaisa ? 'UNPAID: NOT A RECEIPT' : null;
}

const ReceiptOrder = ({ order }: { readonly order: OrderView }): ReactElement => (
  <>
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
  </>
);
