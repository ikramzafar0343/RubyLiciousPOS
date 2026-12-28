import type { ReactElement } from 'react';
import { calculateLineTotal, formatRupees } from '@ruby/business-rules';
import type { OrderView, ReceiptWords } from '@ruby/desktop-backend/bridge';
import { dayOf, timeOf } from '@/shared/format/dates';
import styles from './OrderPapers.module.css';
import { lineDetails, lineText, paymentLook, typeAndPlace } from './orderText';

const paymentWords = {
  paid: 'Paid',
  unpaid: 'Unpaid',
  partlyPaid: 'Partly paid',
  refunded: 'Refunded',
  notCharged: 'Not charged',
} as const;

const whenOf = (order: OrderView): string => `${dayOf(order.createdAt)}, ${timeOf(order.createdAt)}`;

interface ReceiptPaperProps {
  readonly words: ReceiptWords;
  /** Without an order only the fixed words are shown, for the preview in the settings. */
  readonly order: OrderView | null;
}

export function ReceiptPaper({ words, order }: ReceiptPaperProps): ReactElement {
  return (
    <section aria-label="Receipt" className={styles['paper']}>
      <img src="/logo.webp" alt="" className={styles['logo']} />
      <p className={styles['name']}>{words.name}</p>
      <p className={styles['about']}>
        {words.tagline}
        <br />
        {words.phone}
      </p>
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

function ReceiptOrder({ order }: { readonly order: OrderView }): ReactElement {
  return (
    <>
      <div className={styles['head']}>
        <b>{order.orderNumber}</b>
        <span className={styles['type']}>
          {typeAndPlace(order)}
          <br />
          {whenOf(order)}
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
}

/** Large words for the cook, without prices. */
export function KitchenPaper({ order }: { readonly order: OrderView }): ReactElement {
  return (
    <section aria-label="Kitchen ticket" className={styles['paper']}>
      <p className={styles['kitchenNumber']}>{order.orderNumber}</p>
      <p className={styles['kitchenType']}>
        {typeAndPlace(order)}
        <br />
        {whenOf(order)}
      </p>
      {order.lines.map((line) => (
        <p key={line.lineId} className={styles['dish']}>
          {line.quantity} x {line.itemName}
          <span className={styles['dishDetails']}>{lineDetails(line)}</span>
        </p>
      ))}
    </section>
  );
}
