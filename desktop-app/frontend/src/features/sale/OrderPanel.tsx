'use client';

import { useRouter } from 'next/navigation';
import type { ReactElement } from 'react';
import { HatPattern, PaymentBadge, StageBadge } from '@ruby/design';
import type { Cart } from '@/shared/cart/cart';
import { useCartActions, useCartState } from '@/shared/cart/CartProvider';
import { CartLines } from './CartLines';
import { CustomerFields } from './CustomerFields';
import styles from './OrderPanel.module.css';
import { PaidSale } from './PaidSale';
import { PayBox } from './PayBox';

/** The dark side of the Sale screen: the order that is being made, or the sale that was just paid. */
export function OrderPanel(): ReactElement {
  const { cart, finished } = useCartState();
  return (
    <aside aria-label="Current order" className={styles['panel']}>
      {finished ? <PaidSale sale={finished} /> : cart && <PresentOrder cart={cart} />}
    </aside>
  );
}

function PresentOrder({ cart }: { readonly cart: Cart }): ReactElement {
  const { clear } = useCartActions();
  const isEmpty = cart.lines.length === 0;
  return (
    <>
      <header className={styles['header']}>
        <div className={styles['titles']}>
          <h2 className={styles['number']}>{cart.opened?.orderNumber ?? 'New order'}</h2>
          <div className={styles['badges']}>
            {cart.opened && <StageBadge stage={cart.opened.stage} />}
            {!isEmpty && (
              <PaymentBadge payment={(cart.opened?.keptPaisa ?? 0) > 0 ? 'partlyPaid' : 'unpaid'} isOnDark />
            )}
          </div>
        </div>
        {(!isEmpty || cart.opened) && (
          <button type="button" onClick={clear} className={styles['clear']}>
            {cart.opened ? 'Close' : 'Clear'}
          </button>
        )}
      </header>
      <Notice />
      {isEmpty ? (
        <div className={styles['empty']}>
          <HatPattern />
          <img src="/logo.webp" alt="" className={styles['logo']} />
          <p className={styles['promise']}>We serve better</p>
          <p className={styles['hint']}>Choose a dish to start the next order.</p>
        </div>
      ) : (
        <>
          <CustomerFields cart={cart} />
          <CartLines cart={cart} />
          <PayBox key={cart.orderId} cart={cart} />
        </>
      )}
    </>
  );
}

function Notice(): ReactElement | null {
  const { notice } = useCartState();
  const { dismiss } = useCartActions();
  const router = useRouter();
  if (notice === null) return null;
  return (
    <div role="status" className={styles['notice']}>
      <span className={styles['noticeText']}>{notice}</span>
      <button
        type="button"
        className={styles['seeOrders']}
        onClick={() => {
          dismiss();
          router.push('/orders/');
        }}
      >
        See orders
      </button>
    </div>
  );
}
