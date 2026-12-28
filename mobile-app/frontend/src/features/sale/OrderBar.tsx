'use client';

import type { ReactElement } from 'react';
import { formatRupees } from '@ruby/business-rules';
import { countText, dueOf } from '@ruby/orders';
import { useCartState } from '@/shared/cart/CartProvider';
import { goTo } from '@/shared/navigation/useView';
import styles from './OrderBar.module.css';

/** The order that is being made, always at the bottom of the menu. */
export function OrderBar(): ReactElement {
  const { cart } = useCartState();
  const count = cart?.lines.reduce((sum, line) => sum + line.quantity, 0) ?? 0;
  return (
    <div className={styles['bar']}>
      <button type="button" disabled={!cart} onClick={() => goTo('order')} className={styles['open']}>
        <span>
          <span className={styles['count']}>
            {cart?.opened ? `${cart.opened.orderNumber}, ` : ''}
            {countText(count, 'item', 'items')}
          </span>
          <span className={styles['total']}>{cart ? formatRupees(dueOf(cart)) : ''}</span>
        </span>
        <span className={styles['view']}>View order</span>
      </button>
    </div>
  );
}
