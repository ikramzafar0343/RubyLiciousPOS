'use client';

import { useState, type ReactElement } from 'react';
import { formatRupees, toPaisa, type Paisa } from '@ruby/business-rules';
import type { ShiftView } from '@ruby/mobile-backend/bridge';
import { Button, classNames, Dialog, TextField } from '@ruby/design';
import { useCartState } from '@/shared/cart/CartProvider';
import { openModule } from '@/shared/navigation/useView';
import { ask } from '@/shared/phone/bridge';
import { useStatus } from '@/shared/phone/PhoneProvider';
import { useSubmit } from '@/shared/phone/useSubmit';
import { countText, readRupees, rupeesText } from '@ruby/orders';
import { Card } from '@/shared/ui/Card';
import styles from './CloseShift.module.css';

interface CloseShiftProps {
  readonly shift: ShiftView;
  readonly expected: Paisa;
}

export function CloseShift({ shift, expected }: CloseShiftProps): ReactElement {
  const { openOrders, sync } = useStatus();
  const { cart, finished } = useCartState();
  const [typed, setTyped] = useState('');
  const [isAsking, setIsAsking] = useState(false);
  const counted = readRupees(typed);
  const hasCart = cart !== null && !finished && cart.lines.length > 0;
  const difference = counted === null ? null : toPaisa(counted - expected);

  const { problem, isBusy, submit } = useSubmit(
    async () => {
      const answer = await ask('closeShift', { shiftId: shift.shiftId, countedPaisa: counted ?? toPaisa(0) });
      if (!answer.ok) return answer;
      openModule('menu');
      return ask('signOut', null);
    },
    () => setIsAsking(false),
  );

  return (
    <Card title="Close the shift">
      <TextField
        label="Cash counted, Rs"
        look="big"
        inputMode="numeric"
        placeholder="0"
        value={typed}
        onChange={(text) => setTyped(rupeesText(text, 7))}
      />
      <p role="status" className={classNames(styles['gap'], difference !== null && styles[toneOf(difference)])}>
        {difference === null ? 'Count the drawer, then type the amount.' : gapText(difference)}
      </p>
      <p className={styles['note']}>
        {hasCart
          ? 'Finish, hold or clear the order on this phone first.'
          : openOrders > 0
            ? `${countText(openOrders, 'open order stays', 'open orders stay')} for the next shift.`
            : ''}
      </p>
      <Button
        look="ink"
        size="large"
        isWide
        disabled={difference === null || hasCart}
        onClick={() => setIsAsking(true)}
      >
        Close shift and lock
      </Button>
      {isAsking && difference !== null && (
        <Dialog title="Close the shift?" onClose={() => setIsAsking(false)}>
          <div className={styles['ask']}>
            <p>
              You counted <b>{formatRupees(counted ?? toPaisa(0))}</b>. {gapText(difference)} A closed shift cannot be
              changed.
            </p>
            {sync.waiting > 0 && sync.connection !== 'none' && (
              <p>
                {countText(sync.waiting, 'change is', 'changes are')} not synced yet. Everything stays on this phone.
                Open the app where the internet works, so it can sync.
              </p>
            )}
            {problem !== null && (
              <p role="alert" className={styles['short']}>
                {problem}
              </p>
            )}
            <div className={styles['buttons']}>
              <Button size="large" isWide onClick={() => setIsAsking(false)}>
                Keep it open
              </Button>
              <Button look="ink" size="large" isWide disabled={isBusy} onClick={submit}>
                Yes, close it
              </Button>
            </div>
          </div>
        </Dialog>
      )}
    </Card>
  );
}

const toneOf = (difference: Paisa): 'right' | 'short' => (difference === 0 ? 'right' : 'short');

function gapText(difference: Paisa): string {
  if (difference === 0) return 'Cash matches.';
  return `${difference < 0 ? 'Short' : 'Over'} by ${formatRupees(toPaisa(Math.abs(difference)))}.`;
}
