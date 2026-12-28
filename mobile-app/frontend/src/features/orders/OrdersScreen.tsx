'use client';

import { useMemo, useState, type ReactElement } from 'react';
import type { OrderStage } from '@ruby/business-rules';
import { Chip, stageNames } from '@ruby/design';
import type { OrderView } from '@ruby/mobile-backend/bridge';
import { goBack, goTo, replaceWith, type Place } from '@/shared/navigation/useView';
import { useStatus } from '@/shared/phone/PhoneProvider';
import { useRead } from '@/shared/phone/useRead';
import { Header } from '@/shared/ui/Header';
import { EmptyMessage, LoadingMessage, ProblemMessage } from '@/shared/ui/Message';
import { EditOrder } from './EditOrder';
import { OrderPapers } from './OrderPapers';
import styles from './OrdersScreen.module.css';
import { OrderTicket } from './OrderTicket';
import { ReasonDialog } from './ReasonDialog';
import { useOrderActions } from './useOrderActions';

const stages: ReadonlyArray<OrderStage | 'all'> = ['all', 'held', 'kitchen', 'ready', 'completed', 'cancelled'];
const close = (): void => goBack('orders');

/** Every open order, and the finished ones of today. */
export default function OrdersScreen({ place }: { readonly place: Place }): ReactElement {
  const { sync, openOrders, today } = useStatus();
  const [stage, setStage] = useState<OrderStage | 'all'>('all');
  const version = `${openOrders} ${sync.waiting} ${sync.feedPosition} ${today ?? ''}`;
  const { value, problem, reload } = useRead('readOrders', null, version);
  const actions = useOrderActions(reload);

  const orders = useMemo(() => (value ? newestFirst([...value.open, ...value.finished]) : null), [value]);
  const shown = orders?.filter((order) => stage === 'all' || order.stage === stage) ?? [];
  const chosen = orders?.find(({ orderId }) => orderId === place.recordId);
  const buttons = {
    actions,
    onOpen: (request: { kind: 'papers' | 'edit' | 'cancel' | 'delete'; order: OrderView }) =>
      goTo('orders', request.kind, request.order.orderId),
  };

  return (
    <>
      <Header title="Orders">
        <div role="group" aria-label="Stage" className={styles['tabs']}>
          {stages.map((name) => (
            <Chip key={name} isOn={stage === name} onChoose={() => setStage(name)}>
              {name === 'all' ? 'All' : stageNames[name]}
            </Chip>
          ))}
        </div>
      </Header>
      <main key={stage} className={styles['list']}>
        {problem !== null && <ProblemMessage text={problem} onRetry={() => void reload()} />}
        {!orders && problem === null && <LoadingMessage />}
        {shown.map((order) => (
          <OrderTicket key={order.orderId} order={order} {...buttons} />
        ))}
        {orders && shown.length === 0 && <EmptyMessage>No orders here.</EmptyMessage>}
      </main>

      {chosen && place.panel === 'papers' && <OrderPapers order={chosen} onClose={close} />}
      {chosen && place.panel === 'edit' && (
        <EditOrder
          key={chosen.orderId}
          order={chosen}
          onSave={actions.save}
          onDelete={() => replaceWith('orders', 'delete', chosen.orderId)}
          onClose={close}
        />
      )}
      {chosen && (place.panel === 'cancel' || place.panel === 'delete') && (
        <ReasonDialog
          order={chosen}
          step={place.panel}
          onClose={close}
          onConfirm={async (reason) => {
            const run = place.panel === 'delete' ? actions.remove : actions.cancel;
            const failure = await run(chosen, reason);
            if (failure === null) close();
            return failure;
          }}
        />
      )}
    </>
  );
}

const newestFirst = (orders: readonly OrderView[]): OrderView[] =>
  orders.toSorted((left, right) => (left.createdAt < right.createdAt ? 1 : -1));
