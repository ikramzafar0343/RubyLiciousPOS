'use client';

import type { ReactElement } from 'react';
import { expectedInDrawer, formatRupees, toPaisa, type Paisa } from '@ruby/business-rules';
import type { ShiftView } from '@ruby/desktop-backend/bridge';
import { HatPattern } from '@ruby/design';
import { useStatus } from '@/shared/counter/CounterProvider';
import { useRead } from '@/shared/counter/useRead';
import { dayOf, timeOf } from '@/shared/format/dates';
import { Cards } from '@/shared/ui/Card';
import { LoadingMessage, ProblemMessage } from '@/shared/ui/Message';
import { Screen, ScrollArea } from '@/shared/ui/Screen';
import { CashMoves } from './CashMoves';
import { CloseShift } from './CloseShift';
import styles from './ShiftScreen.module.css';

export function ShiftScreen(): ReactElement {
  const { openOrders } = useStatus();
  const { value, problem, reload } = useRead('readShift', null, openOrders);
  return (
    <Screen title="Shift" subtitle={value ? startedText(value.shift) : ''}>
      {problem !== null && <ProblemMessage text={problem} onRetry={() => void reload()} />}
      {!value && problem === null && <LoadingMessage />}
      {value && (
        <ScrollArea>
          <Cards>
            <Drawer money={value.money} />
            <CloseShift shift={value.shift} expected={expectedInDrawer(value.money)} />
            <CashMoves movements={value.movements} onSaved={reload} />
          </Cards>
        </ScrollArea>
      )}
    </Screen>
  );
}

const startedText = ({ openedByName, openedAt }: ShiftView['shift']): string =>
  `Started by ${openedByName}, ${dayOf(openedAt)} at ${timeOf(openedAt)}`;

function Drawer({ money }: { readonly money: ShiftView['money'] }): ReactElement {
  const fromOrders = toPaisa(money.takenPaisa - money.refundedPaisa);
  const parts: ReadonlyArray<readonly [string, string]> = [
    ['Cash at the start', formatRupees(money.openingPaisa)],
    ['Cash from orders', signed(fromOrders)],
    ['Put in', signed(money.putInPaisa)],
    ['Taken out', signed(toPaisa(0 - money.takenOutPaisa))],
  ];
  return (
    <section aria-label="Should be in the drawer" className={styles['drawer']}>
      <HatPattern />
      <p className={styles['label']}>Should be in the drawer</p>
      <p className={styles['sum']}>{formatRupees(expectedInDrawer(money))}</p>
      <dl>
        {parts.map(([label, value]) => (
          <div key={label} className={styles['part']}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

const signed = (amount: Paisa): string => {
  const words = formatRupees(toPaisa(Math.abs(amount)));
  return amount === 0 ? words : `${amount < 0 ? '−' : '+'} ${words}`;
};
