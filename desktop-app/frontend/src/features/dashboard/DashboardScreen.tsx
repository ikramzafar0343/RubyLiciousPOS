'use client';

import Link from 'next/link';
import { useState, type ReactElement } from 'react';
import { formatRupees, formatStockAmount, stockLevel, toPaisa } from '@ruby/business-rules';
import type { Dashboard, DashboardPeriod, StageCount, StockItem } from '@ruby/desktop-backend/bridge';
import { classNames, Icon, stageNames } from '@ruby/design';
import { useStatus } from '@/shared/counter/CounterProvider';
import { useRead } from '@/shared/counter/useRead';
import { countText } from '@/shared/format/text';
import { Card, Cards } from '@/shared/ui/Card';
import { Dish } from '@/shared/ui/Dish';
import { LoadingMessage, ProblemMessage } from '@/shared/ui/Message';
import { Screen, ScrollArea } from '@/shared/ui/Screen';
import { StockBadge } from '@/shared/ui/StockBadge';
import { CashChart } from './CashChart';
import styles from './DashboardScreen.module.css';
import { TypeShare } from './TypeShare';

export function DashboardScreen(): ReactElement {
  const { openOrders, today } = useStatus();
  const [period, setPeriod] = useState<DashboardPeriod>('week');
  const dashboard = useRead('readDashboard', { period }, `${openOrders} ${today ?? ''}`);
  const stock = useRead('readStock', null);
  const { value, problem, reload } = dashboard;
  return (
    <Screen title="Dashboard" subtitle="Orders and cash of this counter. Every change shows here at once.">
      {problem !== null && <ProblemMessage text={problem} onRetry={() => void reload()} />}
      {!value && problem === null && <LoadingMessage />}
      {value && (
        <ScrollArea>
          <Cards>
            <CashChart dashboard={value} period={period} onPeriod={setPeriod} />
            <TypeShare dashboard={value} />
            <MostOrdered dishes={value.mostOrdered} />
            <OrdersNow counts={value.counts} />
            <StockToBuy items={stock.value} problem={stock.problem} />
          </Cards>
        </ScrollArea>
      )}
    </Screen>
  );
}

function MostOrdered({ dishes }: { readonly dishes: Dashboard['mostOrdered'] }): ReactElement {
  const most = dishes[0]?.quantity ?? 1;
  return (
    <Card title="Most ordered" width="wide">
      {dishes.length === 0 && <p className={styles['none']}>No orders yet.</p>}
      <ol className={styles['list']}>
        {dishes.map(({ name, picture, quantity }) => (
          <li key={name} className={styles['dish']}>
            <Dish picture={picture} name={name} size={48} />
            <span className={styles['dishName']}>{name}</span>
            <span aria-hidden="true" className={styles['bar']}>
              <span className={styles['fill']} style={{ width: `${(quantity / most) * 100}%` }} />
            </span>
            <b className={styles['quantity']}>{quantity}</b>
          </li>
        ))}
      </ol>
    </Card>
  );
}

const flow = ['held', 'kitchen', 'ready', 'completed'] as const;

function OrdersNow({ counts }: { readonly counts: readonly StageCount[] }): ReactElement {
  const unpaid = counts.filter((row) => row.stage !== 'cancelled' && !row.isPaid);
  const orders = unpaid.reduce((sum, row) => sum + row.orders, 0);
  const due = toPaisa(unpaid.reduce((sum, row) => sum + row.totalPaisa - row.keptPaisa, 0));
  return (
    <Card title="Orders right now" width="half">
      <p className={classNames(styles['due'], orders === 0 && styles['allPaid'])}>
        {orders === 0
          ? 'Everything is paid'
          : `${formatRupees(due)}, ${countText(orders, 'order', 'orders')} still to pay`}
      </p>
      <ul className={styles['flow']}>
        {flow.map((stage) => {
          const count = counts.filter((row) => row.stage === stage).reduce((sum, row) => sum + row.orders, 0);
          return (
            <li
              key={stage}
              className={classNames(styles['stage'], styles[stage])}
              style={{ flexGrow: Math.max(count, 0.35) }}
            >
              <Icon name={stage} size={24} weight={2} />
              <b className={styles['count']}>{count}</b>
              {stageNames[stage]}
            </li>
          );
        })}
      </ul>
      <Link href="/orders/" className={styles['link']}>
        Open orders
      </Link>
    </Card>
  );
}

const mostShown = 4;

interface StockToBuyProps {
  readonly items: readonly StockItem[] | null;
  readonly problem: string | null;
}

function StockToBuy({ items, problem }: StockToBuyProps): ReactElement {
  const levelOf = (item: StockItem) => stockLevel(item.amount, item.reorderBelow);
  const toBuy = (items ?? []).filter((item) => levelOf(item) !== 'enough');
  const more = toBuy.length - mostShown;
  return (
    <Card title="Stock to buy" width="narrow">
      {problem !== null && <p role="alert">{problem}</p>}
      {items && toBuy.length === 0 && (
        <p className={styles['none']}>{items.length === 0 ? 'No stock items yet.' : 'Nothing to buy now.'}</p>
      )}
      <ul className={styles['list']}>
        {toBuy.slice(0, mostShown).map((item) => (
          <li key={item.stockItemId} className={styles['buy']}>
            <span className={styles['buyName']}>{item.name}</span>
            <span className={styles['left']}>
              {formatStockAmount(item.amount)} {item.unit}
            </span>
            <StockBadge level={levelOf(item)} />
          </li>
        ))}
      </ul>
      {more > 0 && <p className={styles['none']}>{more} more on the Stock screen.</p>}
      <Link href="/stock/" className={styles['link']}>
        Open stock
      </Link>
    </Card>
  );
}
