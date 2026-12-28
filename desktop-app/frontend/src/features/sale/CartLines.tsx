'use client';

import { useEffect, useRef, type ReactElement } from 'react';
import { calculateLineTotal, formatRupees } from '@ruby/business-rules';
import { Stepper } from '@ruby/design';
import { areLinesLocked, changeQuantity, chooseNextSauce, type Cart, type CartLine } from '@/shared/cart/cart';
import { useCartActions } from '@/shared/cart/CartProvider';
import { Dish } from '@/shared/ui/Dish';
import styles from './CartLines.module.css';

export function CartLines({ cart }: { readonly cart: Cart }): ReactElement {
  const isLocked = areLinesLocked(cart);
  const list = useRef<HTMLUListElement>(null);
  const seen = useRef(cart.lines.length);

  // A new line is added at the end, so the list moves there. Changing an old line does not move it.
  useEffect(() => {
    if (cart.lines.length > seen.current) list.current?.scrollTo({ top: list.current.scrollHeight });
    seen.current = cart.lines.length;
  }, [cart.lines.length]);

  return (
    <ul ref={list} aria-label="Items" tabIndex={-1} className={styles['list']}>
      {cart.lines.map((line) => (
        <Line key={line.lineId} line={line} isLocked={isLocked} />
      ))}
    </ul>
  );
}

function Line({ line, isLocked }: { readonly line: CartLine; readonly isLocked: boolean }): ReactElement {
  const { change } = useCartActions();
  const step = (by: number): void =>
    change((cart) => ({ ...cart, lines: changeQuantity(cart.lines, line.lineId, by) }));
  const canChooseSauce = !isLocked && line.sauces.length > 1;
  return (
    <li className={styles['line']}>
      <span className={styles['picture']}>
        <Dish picture={line.picture} name={line.itemName} size={60} />
      </span>
      <div className={styles['words']}>
        <h3 className={styles['name']}>{line.itemName}</h3>
        <p className={styles['size']}>{line.sizeName ?? 'Regular'}</p>
        {canChooseSauce ? (
          <button
            type="button"
            title="Change the sauce"
            className={styles['sauce']}
            onClick={() => change((cart) => ({ ...cart, lines: chooseNextSauce(cart.lines, line.lineId) }))}
          >
            {line.note ?? 'Choose a sauce'}
          </button>
        ) : (
          line.note !== null && <p className={styles['size']}>{line.note}</p>
        )}
      </div>
      <div className={styles['numbers']}>
        <span className={styles['price']}>{formatRupees(calculateLineTotal(line))}</span>
        {isLocked ? (
          <span className={styles['quantity']}>Qty {line.quantity}</span>
        ) : (
          <Stepper
            look="onDark"
            value={String(line.quantity)}
            lessLabel={`One less ${line.itemName}`}
            moreLabel={`One more ${line.itemName}`}
            onLess={() => step(-1)}
            onMore={() => step(1)}
          />
        )}
      </div>
    </li>
  );
}
