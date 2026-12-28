'use client';

import type { ReactElement } from 'react';
import { formatRupees } from '@ruby/business-rules';
import type { OrderView } from '@ruby/desktop-backend/bridge';
import { Button, PaymentBadge, StageBadge } from '@ruby/design';
import { useStatus } from '@/shared/counter/CounterProvider';
import { businessDay, timeOf } from '@/shared/format/dates';
import { lineText, paymentLook, typeAndPlace } from '@/shared/orders/orderText';
import { EmptyMessage, LoadingMessage, ProblemMessage } from '@/shared/ui/Message';
import { ScrollArea } from '@/shared/ui/Screen';
import type { OrderButtons } from './orderSteps';
import { OrderTools } from './OrderTicket';
import styles from './OrderList.module.css';
import type { OrderSearch } from './useOrderSearch';

interface OrderListProps extends OrderButtons {
  readonly search: OrderSearch;
}

const headings = ['Order', 'When', 'Items', 'Total', 'Stage', 'Payment', 'Change'];

/** Orders of every day, newest first. */
export function OrderList({ search, ...buttons }: OrderListProps): ReactElement {
  const { orders, problem, hasMore, loadMore, reload } = search;
  if (problem !== null) return <ProblemMessage text={problem} onRetry={() => void reload()} />;
  if (orders === null) return <LoadingMessage />;
  if (orders.length === 0) return <EmptyMessage>No order matches.</EmptyMessage>;
  return (
    <ScrollArea>
      <table className={styles['table']}>
        <thead>
          <tr>
            {headings.map((heading) => (
              <th key={heading} scope="col">
                {heading}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {orders.map((order) => (
            <Row key={order.orderId} order={order} {...buttons} />
          ))}
        </tbody>
      </table>
      {hasMore && (
        <div className={styles['more']}>
          <Button size="medium" onClick={() => void loadMore()}>
            Show more
          </Button>
        </div>
      )}
    </ScrollArea>
  );
}

function Row({ order, ...buttons }: OrderButtons & { readonly order: OrderView }): ReactElement {
  const { today } = useStatus();
  return (
    <tr>
      <th scope="row" className={styles['number']}>
        {order.orderNumber}
      </th>
      <td className={styles['when']}>
        {businessDay(order.businessDate, today)}
        <span className={styles['small']}>
          {timeOf(order.createdAt)}, {typeAndPlace(order)}
        </span>
      </td>
      <td className={styles['items']}>{order.lines.map(lineText).join(', ')}</td>
      <td className={styles['number']}>{formatRupees(order.totalPaisa)}</td>
      <td>
        <StageBadge stage={order.stage} />
      </td>
      <td>
        <PaymentBadge payment={paymentLook(order)} />
      </td>
      <td className={styles['tools']}>
        <OrderTools order={order} {...buttons} />
      </td>
    </tr>
  );
}
