'use client';

import type { ReactElement } from 'react';
import { formatRupees, toPaisa } from '@ruby/business-rules';
import { Button, classNames, Icon, stageNames } from '@ruby/design';
import type { StageCount } from '@ruby/mobile-backend/bridge';
import { countText } from '@ruby/orders';
import { openModule } from '@/shared/navigation/useView';
import { Card } from '@/shared/ui/Card';
import styles from './OrdersNow.module.css';

const flow = ['held', 'kitchen', 'ready', 'completed'] as const;

export function OrdersNow({ counts }: { readonly counts: readonly StageCount[] }): ReactElement {
  const unpaid = counts.filter((row) => row.stage !== 'cancelled' && !row.isPaid);
  const orders = unpaid.reduce((sum, row) => sum + row.orders, 0);
  const due = toPaisa(unpaid.reduce((sum, row) => sum + row.totalPaisa - row.keptPaisa, 0));
  return (
    <Card title="Orders right now">
      <p className={classNames(styles['due'], orders === 0 && styles['allPaid'])}>
        {orders === 0
          ? 'Everything is paid'
          : `${formatRupees(due)}, ${countText(orders, 'order', 'orders')} still to pay`}
      </p>
      <ul className={styles['flow']}>
        {flow.map((stage) => (
          <li key={stage} className={classNames(styles['stage'], styles[stage])}>
            <Icon name={stage} size={24} weight={2} />
            <b className={styles['count']}>
              {counts.filter((row) => row.stage === stage).reduce((sum, row) => sum + row.orders, 0)}
            </b>
            {stageNames[stage]}
          </li>
        ))}
      </ul>
      <div className={styles['link']}>
        <Button size="medium" isWide onClick={() => openModule('orders')}>
          Open orders
        </Button>
      </div>
    </Card>
  );
}
