'use client';

import { useState, type ReactElement } from 'react';
import { formatRupees, likelyCash, rupees, toPaisa, type Paisa } from '@ruby/business-rules';
import { classNames, Icon } from '@ruby/design';
import { areLinesLocked, dueOf, type Cart } from '@/shared/cart/cart';
import { useCartActions } from '@/shared/cart/CartProvider';
import { countText, digitsOnly } from '@/shared/format/text';
import styles from './PayBox.module.css';

export function PayBox({ cart }: { readonly cart: Cart }): ReactElement {
  const { save } = useCartActions();
  // The amount typed by hand, or the exact amount of a quick button, which can have paisa.
  const [received, setReceived] = useState<{ readonly text: string; readonly paisa: Paisa }>(noCash);
  const [problem, setProblem] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const due = dueOf(cart);
  const isEnough = received.paisa >= due && due > 0;
  const difference = toPaisa(received.paisa === 0 ? 0 : Math.abs(received.paisa - due));
  const count = cart.lines.reduce((sum, line) => sum + line.quantity, 0);

  const send = async (stage: 'held' | 'kitchen', tendered: Paisa | null): Promise<void> => {
    if (isBusy) return;
    setIsBusy(true);
    const failure = await save(stage, tendered);
    setIsBusy(false);
    setProblem(failure);
    if (failure !== null && cart.orderType === 'delivery' && cart.place.trim() === '') {
      document.getElementById('order-place')?.focus();
    }
  };

  return (
    <form
      className={styles['box']}
      onSubmit={(event) => {
        event.preventDefault();
        if (isEnough) void send('kitchen', received.paisa);
      }}
    >
      <div className={styles['totalRow']}>
        <p className={styles['count']}>
          {(cart.opened?.keptPaisa ?? 0) > 0 ? 'Still to pay' : 'Total'}
          <br />
          {countText(count, 'item', 'items')}
        </p>
        <p className={styles['total']}>{formatRupees(due)}</p>
      </div>
      <div role="group" aria-label="Quick cash" className={styles['quick']}>
        {likelyCash(due).map((amount) => (
          <button
            key={amount}
            type="button"
            aria-pressed={received.paisa === amount}
            onClick={() => setReceived({ text: amountText(amount), paisa: amount })}
            className={classNames(styles['note'], received.paisa === amount && styles['noteOn'])}
          >
            {amount === due ? 'Exact' : amountText(amount)}
          </button>
        ))}
      </div>
      <div className={styles['cashRow']}>
        <label className={styles['label']}>
          Cash received
          <input
            id="cash-received"
            inputMode="numeric"
            autoComplete="off"
            placeholder="0"
            title="F4 jumps here. Enter takes the cash."
            value={received.text}
            onChange={(event) => {
              const text = digitsOnly(event.target.value, 6);
              setReceived({ text, paisa: rupees(Number(text)) });
            }}
            className={styles['cash']}
          />
        </label>
        <p className={classNames(styles['label'], styles['right'])}>
          {received.paisa > 0 && !isEnough ? 'Still to pay' : 'Give back'}
          <output className={classNames(styles['change'], isEnough && styles['changeOn'])}>
            {formatRupees(difference)}
          </output>
        </p>
      </div>
      {problem !== null && (
        <p role="alert" className={styles['problem']}>
          {problem}
        </p>
      )}
      {!areLinesLocked(cart) && (
        <div className={styles['later']}>
          <button
            type="button"
            disabled={isBusy}
            onClick={() => void send('held', null)}
            className={classNames(styles['park'], styles['hold'])}
          >
            <Icon name="held" size={18} weight={2.2} />
            Hold
          </button>
          <button
            type="button"
            disabled={isBusy}
            onClick={() => void send('kitchen', null)}
            className={classNames(styles['park'], styles['kitchen'])}
          >
            Kitchen, pay later
          </button>
        </div>
      )}
      <button type="submit" disabled={!isEnough || isBusy} className={styles['pay']}>
        Take cash, {formatRupees(due)}
      </button>
    </form>
  );
}

const noCash = { text: '', paisa: toPaisa(0) };
const amountText = (amount: Paisa): string => formatRupees(amount).replace('Rs ', '');
