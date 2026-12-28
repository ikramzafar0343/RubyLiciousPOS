'use client';

import type { ReactElement } from 'react';
import { calculateLineTotal, formatRupees } from '@ruby/business-rules';
import { PaymentBadge, StageBadge } from '@ruby/design';
import { lineText, orderTypeNames } from '@ruby/orders';
import sheet from '@/features/sale/OrderSheet.module.css';
import { useCartActions, type FinishedSale } from '@/shared/cart/CartProvider';
import { goBack } from '@/shared/navigation/useView';
import { useStatus } from '@/shared/phone/PhoneProvider';
import { useRead } from '@/shared/phone/useRead';
import { PrintButtons } from '@/shared/printing/PrintButtons';
import styles from './PaidSale.module.css';

/** After the payment the change is the largest thing on the screen. */
export function PaidSale({ sale }: { readonly sale: FinishedSale }): ReactElement {
  const { dismiss } = useCartActions();
  const { value: words } = useRead('readReceiptWords', null);
  return (
    <>
      <header className={sheet['header']}>
        <div className={sheet['titles']}>
          <h1 className={sheet['number']}>{sale.orderNumber}</h1>
          <div className={sheet['badges']}>
            <StageBadge stage={sale.stage} />
            <PaymentBadge payment="paid" isOnDark />
          </div>
        </div>
      </header>
      <div className={styles['scroll']}>
        <p className={styles['giveBack']}>Give back</p>
        <p className={styles['change']}>{formatRupees(sale.changePaisa)}</p>
        <div className={styles['receipt']}>
          <img src="/logo.webp" alt={words?.name ?? ''} className={styles['logo']} />
          <p className={styles['phone']}>{words?.phone}</p>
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
        <SavedNote orderId={sale.orderId} />
        <PrintButtons order={sale} isOnDark />
      </div>
      <div className={styles['footer']}>
        <button
          type="button"
          autoFocus
          className={styles['next']}
          onClick={() => {
            dismiss();
            goBack('menu');
          }}
        >
          Start next order
        </button>
      </div>
    </>
  );
}

/** Uses the exact words Saved and Synced, and says Synced only when the cloud has confirmed this order (UI-13). */
function SavedNote({ orderId }: { readonly orderId: string }): ReactElement {
  const { sync } = useStatus();
  const { value } = useRead('readOrder', { orderId }, `${sync.waiting} ${sync.feedPosition}`);
  let text = 'Saved on this phone. Waiting to sync.';
  if (sync.connection === 'none') text = 'Saved on this phone.';
  else if (value?.isWaitingToSync === false) text = 'Saved. Synced.';
  else if (sync.connection === 'offline') text = 'Saved on this phone. It syncs when the internet is back.';
  return (
    <p role="status" className={styles['saved']}>
      {text}
    </p>
  );
}

const plain = (amount: Parameters<typeof formatRupees>[0]): string => formatRupees(amount).replace('Rs ', '');
