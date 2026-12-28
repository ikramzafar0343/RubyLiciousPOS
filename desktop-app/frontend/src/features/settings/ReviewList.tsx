'use client';

import { useState, type ReactElement } from 'react';
import { formatRupees, formatStockAmount } from '@ruby/business-rules';
import type { ActionAnswer, MenuItem, OrderView, ReviewItem, StockItem } from '@ruby/desktop-backend/bridge';
import { Button } from '@ruby/design';
import { ask } from '@/shared/counter/bridge';
import { useStatus } from '@/shared/counter/CounterProvider';
import { useRead } from '@/shared/counter/useRead';
import { useFeedback } from '@/shared/feedback/ToastProvider';
import { businessDay, dayOf, timeOf } from '@/shared/format/dates';
import { accepting, extraMoney, givingBackExtra } from '@/shared/orders/orderChange';
import { lineText, typeAndPlace } from '@/shared/orders/orderText';
import { reviewText } from '@/shared/orders/reviewText';
import { Card } from '@/shared/ui/Card';
import { EmptyMessage, LoadingMessage, ProblemMessage } from '@/shared/ui/Message';
import styles from './ReviewList.module.css';

type Send = (done: string, run: () => Promise<ActionAnswer<unknown>>) => void;

/** What two counters did differently while they could not see each other. A manager settles it here. */
export function ReviewList(): ReactElement {
  const { sync } = useStatus();
  const { say, warn } = useFeedback();
  const version = `${sync.feedPosition} ${sync.needsReview} ${sync.waiting}`;
  const { value, problem, reload } = useRead('readReview', null, version);
  const [isBusy, setIsBusy] = useState(false);

  const send: Send = (done, run) => {
    if (isBusy) return;
    setIsBusy(true);
    void run().then(async (answer) => {
      if (answer.ok) say(done);
      else warn(answer.message);
      await reload();
      setIsBusy(false);
    });
  };
  const isEmpty = value?.orders.length === 0 && value.items.length === 0;
  return (
    <Card title="Needs review" subtitle="Two counters changed the same thing. Nothing is lost.">
      {problem !== null && <ProblemMessage text={problem} onRetry={() => void reload()} />}
      {!value && problem === null && <LoadingMessage />}
      {isEmpty && <EmptyMessage>Nothing needs a check.</EmptyMessage>}
      <ul className={styles['rows']}>
        {value?.orders.map((order) => (
          <OrderRow key={order.orderId} order={order} isBusy={isBusy} send={send} />
        ))}
        {value?.items.map((item) => (
          <ItemRow key={item.mutationId} item={item} isBusy={isBusy} send={send} />
        ))}
      </ul>
    </Card>
  );
}

interface RowProps {
  readonly isBusy: boolean;
  readonly send: Send;
}

function OrderRow({ order, isBusy, send }: RowProps & { readonly order: OrderView }): ReactElement {
  const { today } = useStatus();
  const extra = extraMoney(order);
  const reason = reviewText(order.reviewReason ?? '');
  return (
    <li className={styles['row']}>
      <div className={styles['words']}>
        <h3 className={styles['name']}>
          {order.orderNumber}, {formatRupees(order.totalPaisa)}
        </h3>
        <p className={styles['reason']}>Check this order: {reason}.</p>
        <p className={styles['detail']}>
          {typeAndPlace(order)}, {businessDay(order.businessDate, today)}, {timeOf(order.createdAt)}. Money kept:{' '}
          {formatRupees(order.keptPaisa)}
        </p>
        <p className={styles['detail']}>{order.lines.map(lineText).join(', ')}</p>
      </div>
      <div className={styles['buttons']}>
        {extra > 0 && (
          <Button
            size="medium"
            disabled={isBusy}
            onClick={() =>
              send(`${order.orderNumber}: ${formatRupees(extra)} given back`, () =>
                ask('changeOrder', { change: givingBackExtra(order, 'Taken twice or cancelled'), manager: null }),
              )
            }
          >
            Give back {formatRupees(extra)}
          </Button>
        )}
        <Button
          size="medium"
          look="ink"
          disabled={isBusy}
          onClick={() =>
            send(`${order.orderNumber} checked`, () => ask('changeOrder', { change: accepting(order), manager: null }))
          }
        >
          It is right
        </Button>
      </div>
    </li>
  );
}

function ItemRow({ item, isBusy, send }: RowProps & { readonly item: ReviewItem }): ReactElement {
  const settle = (done: string, isMineUsed: boolean): void => {
    send(done, () => ask('settleReview', { mutationId: item.mutationId, isMineUsed }));
  };
  const when = `${dayOf(item.occurredAt)}, ${timeOf(item.occurredAt)}`;
  if (item.kind === 'refused') {
    return (
      <li className={styles['row']}>
        <div className={styles['words']}>
          <h3 className={styles['name']}>{kindNames[item.entryKind] ?? 'Saved work'}</h3>
          <p className={styles['reason']}>Saved on this PC, but {reviewText(item.reason)}.</p>
          <p className={styles['detail']}>{when}</p>
        </div>
        <div className={styles['buttons']}>
          <Button size="medium" disabled={isBusy} onClick={() => settle('Marked as seen', false)}>
            I have seen it
          </Button>
        </div>
      </li>
    );
  }
  const [mine, other] =
    item.kind === 'menuItem'
      ? [productText(item.mine), productText(item.other)]
      : [stockText(item.mine), stockText(item.other)];
  const name = item.other?.name ?? item.mine?.name ?? 'Removed item';
  return (
    <li className={styles['row']}>
      <div className={styles['words']}>
        <h3 className={styles['name']}>{name}</h3>
        <p className={styles['reason']}>Two counters changed this {item.kind === 'menuItem' ? 'product' : 'item'}.</p>
        <p className={styles['detail']}>Used now: {other}</p>
        <p className={styles['detail']}>
          Changed here, {when}: {mine}
        </p>
      </div>
      <div className={styles['buttons']}>
        <Button size="medium" disabled={isBusy} onClick={() => settle(`${name} stays as it is`, false)}>
          Keep the other
        </Button>
        <Button size="medium" look="ink" disabled={isBusy} onClick={() => settle(`${name} updated`, true)}>
          Use mine
        </Button>
      </div>
    </li>
  );
}

const kindNames: Readonly<Record<string, string>> = {
  shiftStarted: 'Start of a shift',
  cashMoved: 'Cash put in or taken out',
  shiftClosed: 'End of a shift',
  menuItemSaved: 'Change of a product',
  menuPictureAdded: 'Photo of a product',
  stockItemSaved: 'Change of a stock item',
  stockMoved: 'Change of a stock amount',
};

function productText(item: MenuItem | null): string {
  if (item === null) return 'removed from the menu';
  const prices = item.prices.flatMap((price) => (price === null ? [] : [formatRupees(price)]));
  return `${item.name}, ${item.category}, ${prices.join(' / ') || 'no price'}, ${item.isOnSale ? 'on sale' : 'sold out'}`;
}

const stockText = (item: Omit<StockItem, 'amount'> | null): string =>
  item === null
    ? 'removed from stock'
    : `${item.name}, reorder below ${formatStockAmount(item.reorderBelow)} ${item.unit}`;
