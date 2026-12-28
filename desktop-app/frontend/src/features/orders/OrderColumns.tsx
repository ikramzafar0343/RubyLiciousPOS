import type { ReactElement } from 'react';
import type { OrderBoard } from '@ruby/desktop-backend/bridge';
import { classNames, Icon, stageNames } from '@ruby/design';
import type { OrderButtons } from './orderSteps';
import { OrderTicket } from './OrderTicket';
import styles from './OrderColumns.module.css';

export type PaymentFilter = 'all' | 'unpaid' | 'paid';

const columns = [
  { stage: 'held', help: 'Not sent to the kitchen yet' },
  { stage: 'kitchen', help: 'Being prepared now' },
  { stage: 'ready', help: 'Waiting to be handed over' },
  { stage: 'completed', help: 'Paid and handed over' },
] as const;

interface OrderColumnsProps extends OrderButtons {
  readonly board: OrderBoard;
  readonly filter: PaymentFilter;
}

export function OrderColumns({ board, filter, ...buttons }: OrderColumnsProps): ReactElement {
  const orders = [...board.open, ...board.finished];
  return (
    <div className={styles['scroll']}>
      <div className={styles['columns']}>
        {columns.map(({ stage, help }) => {
          // Cancelled orders are shown with the finished ones, but they are neither paid nor unpaid.
          const belongs = (row: { stage: string }): boolean =>
            row.stage === stage || (stage === 'completed' && filter === 'all' && row.stage === 'cancelled');
          const shown = orders.filter(
            (order) =>
              belongs(order) && (filter === 'all' || order.keptPaisa >= order.totalPaisa === (filter === 'paid')),
          );
          const count = board.counts
            .filter((row) => belongs(row) && (filter === 'all' || row.isPaid === (filter === 'paid')))
            .reduce((sum, row) => sum + row.orders, 0);
          return (
            <section key={stage} aria-label={stageNames[stage]} className={styles['column']}>
              <header className={classNames(styles['header'], styles[stage])}>
                <span className={styles['icon']}>
                  <Icon name={stage} weight={2} />
                </span>
                <div className={styles['words']}>
                  <h2 className={styles['name']}>{stageNames[stage]}</h2>
                  <p className={styles['help']}>{help}</p>
                </div>
                <span className={styles['count']}>{count}</span>
              </header>
              <div className={styles['tickets']}>
                {shown.map((order) => (
                  <OrderTicket key={order.orderId} order={order} {...buttons} />
                ))}
                {shown.length === 0 && <p className={styles['note']}>No orders here.</p>}
                {shown.length > 0 && count > shown.length && (
                  <p className={styles['note']}>The newest {shown.length} are shown. See the rest in All days.</p>
                )}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
