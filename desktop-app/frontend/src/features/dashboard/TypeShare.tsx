import type { ReactElement } from 'react';
import { formatRupees, toPaisa } from '@ruby/business-rules';
import type { Dashboard } from '@ruby/desktop-backend/bridge';
import { classNames } from '@ruby/design';
import { orderTypeList, orderTypeNames } from '@/shared/orders/orderText';
import { Card } from '@/shared/ui/Card';
import { withoutRs } from './chartMath';
import styles from './TypeShare.module.css';

const radius = 70;
const around = 2 * Math.PI * radius;
const gap = 6;

/** The cash of each order type as a ring. The list next to it says the same in numbers. */
export function TypeShare({ dashboard }: { readonly dashboard: Dashboard }): ReactElement {
  const { byType, cashPaisa } = dashboard;
  // Money given back can make a type negative. It then has no part of the ring.
  const drawn = orderTypeList.map((type) => Math.max(0, byType[type]));
  const all = drawn.reduce((sum, amount) => sum + amount, 0);
  const shares = drawn.map((amount) => (all === 0 ? 0 : amount / all));
  return (
    <Card title="Paid orders by type" width="half">
      <div className={styles['ring']}>
        <svg aria-hidden="true" viewBox="0 0 180 180" width="184" height="184" className={styles['drawing']}>
          <circle cx="90" cy="90" r={radius} className={styles['empty']} />
          {orderTypeList.map((type, index) => {
            const share = shares[index] ?? 0;
            const before = shares.slice(0, index).reduce((sum, part) => sum + part, 0);
            // A single type fills the whole ring without a gap.
            const length = share === 1 ? around : Math.max(0, share * around - gap);
            return (
              length > 0 && (
                <circle
                  key={type}
                  cx="90"
                  cy="90"
                  r={radius}
                  strokeDasharray={`${length} ${around}`}
                  strokeDashoffset={-before * around}
                  className={styles[type]}
                />
              )
            );
          })}
        </svg>
        <p className={styles['middle']}>
          Rs
          <span className={styles['sum']}>{withoutRs(cashPaisa)}</span>
        </p>
      </div>
      <ul className={styles['list']}>
        {orderTypeList.map((type, index) => (
          <li key={type} className={styles['row']}>
            <span aria-hidden="true" className={classNames(styles['dot'], styles[type])} />
            <span className={styles['name']}>{orderTypeNames[type]}</span>
            <span className={styles['share']}>{Math.round((shares[index] ?? 0) * 100)}%</span>
            <b className={styles['amount']}>{formatRupees(toPaisa(byType[type]))}</b>
          </li>
        ))}
      </ul>
    </Card>
  );
}
