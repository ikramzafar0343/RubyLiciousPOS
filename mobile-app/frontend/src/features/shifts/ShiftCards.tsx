'use client';

import type { ReactElement } from 'react';
import { expectedInDrawer, formatRupees, toPaisa, type Paisa } from '@ruby/business-rules';
import { HatPattern } from '@ruby/design';
import type { ShiftView } from '@ruby/mobile-backend/bridge';
import { dayOf, timeOf } from '@ruby/orders';
import { useStatus } from '@/shared/phone/PhoneProvider';
import { useRead } from '@/shared/phone/useRead';
import { LoadingMessage, ProblemMessage } from '@/shared/ui/Message';
import { CashMoves } from './CashMoves';
import { CloseShift } from './CloseShift';
import styles from './ShiftCards.module.css';

/** Every phone has its own cash, so it has its own shift. */
export function ShiftCards(): ReactElement {
  const { sync } = useStatus();
  const { value, problem, reload } = useRead('readShift', null, sync.waiting);
  if (problem !== null) return <ProblemMessage text={problem} onRetry={() => void reload()} />;
  if (!value) return <LoadingMessage />;
  return (
    <>
      <Drawer shift={value} />
      <CashMoves movements={value.movements} onSaved={reload} />
      <CloseShift shift={value} expected={expectedInDrawer(value.money)} />
    </>
  );
}

function Drawer({ shift }: { readonly shift: ShiftView }): ReactElement {
  const { money, openedAt, openedByName } = shift;
  const parts: ReadonlyArray<readonly [string, string]> = [
    ['Cash at the start', formatRupees(money.openingPaisa)],
    ['Cash from orders', signed(toPaisa(money.takenPaisa - money.refundedPaisa))],
    ['Put in', signed(money.putInPaisa)],
    ['Taken out', signed(toPaisa(0 - money.takenOutPaisa))],
  ];
  return (
    <section aria-label="Should be in the drawer" className={styles['drawer']}>
      <HatPattern />
      <p className={styles['label']}>Should be with this phone</p>
      <p className={styles['sum']}>{formatRupees(expectedInDrawer(money))}</p>
      <dl>
        {parts.map(([label, value]) => (
          <div key={label} className={styles['part']}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <p className={styles['started']}>
        Shift started by {openedByName}, {dayOf(openedAt)} at {timeOf(openedAt)}
      </p>
    </section>
  );
}

const signed = (amount: Paisa): string => {
  const words = formatRupees(toPaisa(Math.abs(amount)));
  return amount === 0 ? words : `${amount < 0 ? '−' : '+'} ${words}`;
};
