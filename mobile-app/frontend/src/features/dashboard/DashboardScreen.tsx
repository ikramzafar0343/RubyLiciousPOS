'use client';

import { useState, type ReactElement } from 'react';
import { formatStockAmount, stockLevel } from '@ruby/business-rules';
import { Button, StockBadge } from '@ruby/design';
import type { Dashboard, DashboardPeriod, StockItem } from '@ruby/mobile-backend/bridge';
import { openModule } from '@/shared/navigation/useView';
import { useStatus } from '@/shared/phone/PhoneProvider';
import { useRead } from '@/shared/phone/useRead';
import { Card } from '@/shared/ui/Card';
import { Dish } from '@/shared/ui/Dish';
import { Header } from '@/shared/ui/Header';
import { LoadingMessage, ProblemMessage } from '@/shared/ui/Message';
import module from '@/shared/ui/Module.module.css';
import { CashChart } from './CashChart';
import styles from './DashboardScreen.module.css';
import { OrdersNow } from './OrdersNow';
import { TypeShare } from './TypeShare';

/** The same numbers as on the counter, from the orders that are saved on this phone. */
export default function DashboardScreen(): ReactElement {
  const { openOrders, today, sync } = useStatus();
  const [period, setPeriod] = useState<DashboardPeriod>('week');
  const version = `${openOrders} ${today ?? ''} ${sync.waiting} ${sync.feedPosition}`;
  const { value, problem, reload } = useRead('readDashboard', { period }, version);
  const stock = useRead('readStock', null, sync.feedPosition);
  return (
    <>
      <Header title="Dashboard" />
      <main className={module['cards']}>
        {problem !== null && <ProblemMessage text={problem} onRetry={() => void reload()} />}
        {!value && problem === null && <LoadingMessage />}
        {value && (
          <>
            <CashChart key={value.period} dashboard={value} period={period} onPeriod={setPeriod} />
            <OrdersNow counts={value.counts} />
            <TypeShare dashboard={value} />
            <MostOrdered dishes={value.mostOrdered} />
            <StockToBuy items={stock.value} problem={stock.problem} />
            <p className={styles['none']}>
              {sync.connection === 'none'
                ? 'Only the orders of this phone are counted here.'
                : 'The orders of every device that reached this phone are counted here.'}
            </p>
          </>
        )}
      </main>
    </>
  );
}

function MostOrdered({ dishes }: { readonly dishes: Dashboard['mostOrdered'] }): ReactElement {
  const most = dishes[0]?.quantity ?? 1;
  return (
    <Card title="Most ordered">
      {dishes.length === 0 && <p className={styles['none']}>No orders yet.</p>}
      <ol className={styles['list']}>
        {dishes.map(({ name, picture, quantity }) => (
          <li key={name} className={styles['dish']}>
            <Dish picture={picture} name={name} size={48} />
            <div className={styles['dishWords']}>
              <p className={styles['dishName']}>{name}</p>
              <span aria-hidden="true" className={styles['bar']}>
                <span className={styles['fill']} style={{ width: `${(quantity / most) * 100}%` }} />
              </span>
            </div>
            <b className={styles['quantity']}>{quantity}</b>
          </li>
        ))}
      </ol>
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
    <Card title="Stock to buy">
      {problem !== null && <p role="alert">{problem}</p>}
      {items && toBuy.length === 0 && (
        <p className={styles['none']}>{items.length === 0 ? 'No stock items yet.' : 'Nothing to buy now.'}</p>
      )}
      <ul className={styles['list']}>
        {toBuy.slice(0, mostShown).map((item) => (
          <li key={item.stockItemId} className={styles['buy']}>
            <span className={styles['buyName']}>{item.name}</span>
            <span className={styles['none']}>
              {formatStockAmount(item.amount)} {item.unit}
            </span>
            <StockBadge level={levelOf(item)} />
          </li>
        ))}
      </ul>
      {more > 0 && <p className={styles['none']}>{more} more on the Stock screen.</p>}
      <div className={styles['link']}>
        <Button size="medium" isWide onClick={() => openModule('stock')}>
          Open stock
        </Button>
      </div>
    </Card>
  );
}
