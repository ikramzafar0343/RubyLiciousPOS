'use client';

import type { ReactElement } from 'react';
import { calculateLineTotal, formatRupees } from '@ruby/business-rules';
import { PaymentBadge, StageBadge } from '@ruby/design';
import { useCartActions, type FinishedSale } from '@/shared/cart/CartProvider';
import { useStatus } from '@/shared/counter/CounterProvider';
import { useRead } from '@/shared/counter/useRead';
import { lineText, orderTypeNames } from '@/shared/orders/orderText';
import { paperState } from '@/shared/printing/printerText';
import panel from './OrderPanel.module.css';
import styles from './PaidSale.module.css';

/** After the payment the change is the largest thing on the screen. */
export function PaidSale({ sale }: { readonly sale: FinishedSale }): ReactElement {
  const { dismiss } = useCartActions();
  const { value: settings } = useRead('readSettings', null);
  return (
    <>
      <header className={panel['header']}>
        <div className={panel['titles']}>
          <h2 className={panel['number']}>{sale.orderNumber}</h2>
          <div className={panel['badges']}>
            <StageBadge stage={sale.stage} />
            <PaymentBadge payment="paid" isOnDark />
          </div>
        </div>
      </header>
      <div className={styles['scroll']}>
        <p className={styles['giveBack']}>Give back</p>
        <p className={styles['change']}>{formatRupees(sale.changePaisa)}</p>
        <div className={styles['receipt']}>
          <img src="/logo.webp" alt={settings?.receipt.name ?? ''} className={styles['logo']} />
          <p className={styles['phone']}>{settings?.receipt.phone}</p>
          <div className={styles['headRow']}>
            <span>{sale.orderNumber}</span>
            <span>{orderTypeNames[sale.orderType]}</span>
          </div>
          <div className={styles['lines']}>
            {sale.lines.map((line) => (
              <div key={line.lineId} className={styles['line']}>
                <span className={styles['lineText']}>{lineText(line)}</span>
                <span>{plain(calculateLineTotal(line))}</span>
              </div>
            ))}
          </div>
          <div className={styles['total']}>
            <span>Total</span>
            <span>{formatRupees(sale.totalPaisa)}</span>
          </div>
          <div className={styles['cash']}>
            <span>Cash</span>
            <span>{plain(sale.tenderedPaisa)}</span>
          </div>
          <p aria-hidden="true" className={styles['stamp']}>
            Paid
          </p>
        </div>
        <SavedNote isNew={sale.isNew} />
        <ReceiptNote orderId={sale.orderId} />
      </div>
      <div className={styles['footer']}>
        <button type="button" autoFocus onClick={dismiss} className={styles['next']}>
          Start next order
        </button>
      </div>
    </>
  );
}

/** Uses the exact words Saved and Synced, and says Synced only when the cloud has confirmed it (UI-13). */
function SavedNote({ isNew }: { readonly isNew: boolean }): ReactElement {
  const { sync } = useStatus();
  let text = 'Saved on this PC.';
  if (sync.connection === 'none') text = 'Saved on this PC.';
  else if (isNew && sync.waiting === 0) text = 'Saved. Synced.';
  else if (isNew && sync.connection === 'offline') text = 'Saved on this PC. It syncs when the internet is back.';
  else if (isNew) text = 'Saved on this PC. Waiting to sync.';
  return (
    <p role="status" className={styles['saved']}>
      {text}
    </p>
  );
}

/** Says what really happened to the paper. A sale is safe in every case (PRN-01). */
function ReceiptNote({ orderId }: { readonly orderId: string }): ReactElement | null {
  const { printer } = useStatus();
  const { value } = useRead('readPapers', { orderId }, printer.changes);
  const receipt = value?.find(({ document }) => document === 'receipt');
  const text = receipt
    ? `Receipt: ${paperState(receipt, printer)}.`
    : 'No printer is set up, so no receipt is printed.';
  if (!receipt && printer.isChosen) return null;
  return (
    <p role="status" className={styles['saved']}>
      {text}
    </p>
  );
}

const plain = (amount: Parameters<typeof formatRupees>[0]): string => formatRupees(amount).replace('Rs ', '');
