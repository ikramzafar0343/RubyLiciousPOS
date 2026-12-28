import type { ReactElement } from 'react';
import { classNames } from '@ruby/design';
import type { Cart } from '@/shared/cart/cart';
import { useCartActions } from '@/shared/cart/CartProvider';
import { phoneText } from '@/shared/format/text';
import { orderTypeList, orderTypeNames, placeLabel, placeLimit } from '@/shared/orders/orderText';
import styles from './CustomerFields.module.css';

export function CustomerFields({ cart }: { readonly cart: Cart }): ReactElement {
  const { change } = useCartActions();
  const label = placeLabel(cart.orderType);
  return (
    <div className={styles['fields']}>
      <div role="group" aria-label="Order type" className={styles['types']}>
        {orderTypeList.map((type) => (
          <button
            key={type}
            type="button"
            aria-pressed={type === cart.orderType}
            // A table number is not an address, so the place starts empty again.
            onClick={() => change((now) => (now.orderType === type ? now : { ...now, orderType: type, place: '' }))}
            className={classNames(styles['type'], type === cart.orderType && styles['chosen'])}
          >
            {orderTypeNames[type]}
          </button>
        ))}
      </div>
      <div className={styles['row']}>
        <input
          aria-label="Customer phone"
          placeholder="Customer phone"
          inputMode="tel"
          autoComplete="off"
          value={cart.phone}
          onChange={(event) => change((now) => ({ ...now, phone: phoneText(event.target.value) }))}
          className={styles['field']}
        />
        {label !== null && (
          <input
            id="order-place"
            aria-label={label}
            placeholder={label}
            autoComplete="off"
            maxLength={placeLimit(cart.orderType)}
            value={cart.place}
            onChange={(event) => change((now) => ({ ...now, place: event.target.value }))}
            className={styles['field']}
          />
        )}
      </div>
    </div>
  );
}
