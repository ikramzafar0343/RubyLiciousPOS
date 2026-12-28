import type { ReactElement } from 'react';
import { formatRupees } from '@ruby/business-rules';
import type { OrderView } from '@ruby/desktop-backend/bridge';
import { Button, classNames, Icon, IconButton, PaymentBadge } from '@ruby/design';
import { useStatus } from '@/shared/counter/CounterProvider';
import { businessDay, timeOf } from '@/shared/format/dates';
import { lineText, paymentLook, typeAndPlace } from '@/shared/orders/orderText';
import { reviewText } from '@/shared/orders/reviewText';
import { canEdit, stepsOf, type OrderButtons } from './orderSteps';
import styles from './OrderTicket.module.css';

interface OrderTicketProps extends OrderButtons {
  readonly order: OrderView;
}

export function OrderTicket({ order, ...buttons }: OrderTicketProps): ReactElement {
  const { today, sync } = useStatus();
  const isOnline = sync.connection === 'online';
  const [first, second] = stepsOf(order, isOnline, buttons);
  const isBusy = buttons.actions.busyId !== null;
  const day = order.businessDate === today ? '' : `${businessDay(order.businessDate, today)}, `;
  const edited = order.editedAt === null ? '' : ', edited';
  return (
    <article className={classNames(styles['ticket'], order.stage === 'cancelled' && styles['cancelled'])}>
      <div className={styles['top']}>
        <h3 className={styles['number']}>{order.orderNumber}</h3>
        <PaymentBadge payment={paymentLook(order)} />
      </div>
      <p className={styles['meta']}>{`${typeAndPlace(order)}, ${day}${timeOf(order.createdAt)}${edited}`}</p>
      <ul className={styles['items']}>
        {order.lines.map((line) => (
          <li key={line.lineId}>{lineText(line)}</li>
        ))}
      </ul>
      <div className={styles['bottom']}>
        <p className={styles['total']}>{formatRupees(order.totalPaisa)}</p>
        <OrderTools order={order} {...buttons} />
      </div>
      {order.stage === 'cancelled' && <p className={styles['cancelledWord']}>Cancelled</p>}
      {order.isWaitingToSync && <p className={styles['waiting']}>Waiting to sync</p>}
      {!order.isFromHere && (
        <p className={styles['waiting']}>Made on another counter{isOnline ? '' : '. May be out of date'}</p>
      )}
      {order.reviewReason !== null && (
        <p className={styles['review']}>Needs review: {reviewText(order.reviewReason)}</p>
      )}
      {first && (
        <div className={styles['steps']}>
          <Button look="ink" isWide disabled={isBusy} onClick={first.run}>
            {first.label}
          </Button>
          {second && (
            <Button isWide disabled={isBusy} onClick={second.run}>
              {second.label}
            </Button>
          )}
        </div>
      )}
    </article>
  );
}

/** Receipt, edit and delete. The same three on a ticket and in the list. */
export function OrderTools({ order, onOpen }: OrderTicketProps): ReactElement {
  const { sync } = useStatus();
  return (
    <div className={styles['tools']}>
      <IconButton label={`Receipt for ${order.orderNumber}`} onClick={() => onOpen({ kind: 'papers', order })}>
        <Icon name="receipt" size={20} />
      </IconButton>
      {canEdit(order, sync.connection === 'online') && (
        <>
          {order.stage !== 'cancelled' && (
            <IconButton label={`Edit ${order.orderNumber}`} onClick={() => onOpen({ kind: 'edit', order })}>
              <Icon name="edit" size={20} />
            </IconButton>
          )}
          <IconButton isDanger label={`Delete ${order.orderNumber}`} onClick={() => onOpen({ kind: 'delete', order })}>
            <Icon name="delete" size={20} />
          </IconButton>
        </>
      )}
    </div>
  );
}
