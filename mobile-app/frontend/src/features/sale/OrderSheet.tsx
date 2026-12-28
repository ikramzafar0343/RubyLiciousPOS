'use client';

import type { ReactElement } from 'react';
import { Button, HatPattern, Icon, PaymentBadge, StageBadge } from '@ruby/design';
import type { Cart } from '@ruby/orders';
import { PaidSale } from '@/features/payments/PaidSale';
import { PayBox } from '@/features/payments/PayBox';
import { useCartActions, useCartState } from '@/shared/cart/CartProvider';
import { goBack, replaceWith } from '@/shared/navigation/useView';
import { CartLines } from './CartLines';
import { CustomerFields } from './CustomerFields';
import styles from './OrderSheet.module.css';

const backToMenu = (): void => goBack('menu');

/** The dark sheet over the menu: the order that is being made, or the sale that was just paid. */
export default function OrderSheet(): ReactElement {
  const { cart, finished } = useCartState();
  return (
    <main aria-label="Current order" className={styles['sheet']}>
      {finished ? <PaidSale sale={finished} /> : cart && <PresentOrder cart={cart} />}
    </main>
  );
}

function PresentOrder({ cart }: { readonly cart: Cart }): ReactElement {
  const { clear } = useCartActions();
  const isEmpty = cart.lines.length === 0;
  return (
    <>
      <header className={styles['header']}>
        <button type="button" aria-label="Back to menu" onClick={backToMenu} className={styles['back']}>
          <Icon name="back" weight={1.8} />
        </button>
        <div className={styles['titles']}>
          <h1 className={styles['number']}>{cart.opened?.orderNumber ?? 'New order'}</h1>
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
          <div className={styles['choose']}>
            <Button look="gold" size="medium" onClick={backToMenu}>
              Choose dishes
            </Button>
          </div>
        </div>
      ) : (
        // With the keyboard open there is little room, so then everything scrolls together.
        <div className={styles['body']}>
          <CustomerFields cart={cart} />
          <CartLines cart={cart} />
          <PayBox key={cart.orderId} cart={cart} />
        </div>
      )}
    </>
  );
}

function Notice(): ReactElement | null {
  const { notice } = useCartState();
  const { dismiss } = useCartActions();
  if (notice === null) return null;
  return (
    <div role="status" className={styles['notice']}>
      <span className={styles['noticeText']}>{notice}</span>
      <button
        type="button"
        className={styles['seeOrders']}
        onClick={() => {
          dismiss();
          replaceWith('orders');
        }}
      >
        See orders
      </button>
    </div>
  );
}
