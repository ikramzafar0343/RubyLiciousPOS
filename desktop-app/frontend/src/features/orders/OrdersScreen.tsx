'use client';

import { useState, type ReactElement } from 'react';
import { formatRupees, toPaisa } from '@ruby/business-rules';
import type { StageCount } from '@ruby/desktop-backend/bridge';
import { Chip, TextField } from '@ruby/design';
import { useStatus } from '@/shared/counter/CounterProvider';
import { useRead } from '@/shared/counter/useRead';
import { LoadingMessage, ProblemMessage } from '@/shared/ui/Message';
import { FilterDivider, Screen } from '@/shared/ui/Screen';
import { EditOrder } from './EditOrder';
import { OrderColumns, type PaymentFilter } from './OrderColumns';
import { OrderList } from './OrderList';
import type { OrderPanelRequest } from './orderSteps';
import styles from './OrdersScreen.module.css';
import { PapersDialog } from './PapersDialog';
import { ReasonDialog } from './ReasonDialog';
import { useOrderActions } from './useOrderActions';
import { useOrderSearch } from './useOrderSearch';

const payments: ReadonlyArray<readonly [PaymentFilter, string]> = [
  ['all', 'Paid and unpaid'],
  ['unpaid', 'Unpaid'],
  ['paid', 'Paid'],
];

export function OrdersScreen(): ReactElement {
  const { sync, openOrders, today } = useStatus();
  const [mode, setMode] = useState<'today' | 'all'>('today');
  const [filter, setFilter] = useState<PaymentFilter>('all');
  const [query, setQuery] = useState('');
  const [panel, setPanel] = useState<OrderPanelRequest | null>(null);
  const board = useRead('readBoard', null, `${openOrders} ${sync.waiting} ${sync.feedPosition} ${today ?? ''}`);
  const search = useOrderSearch(query.trim(), filter, mode === 'all');
  const actions = useOrderActions(async () => {
    await Promise.all([board.reload(), mode === 'all' ? search.reload() : undefined]);
  });
  const buttons = { actions, onOpen: setPanel };
  const close = (): void => setPanel(null);

  return (
    <Screen
      title="Orders"
      subtitle="Edit or delete any order, today or older."
      tools={board.value && <Money counts={board.value.counts} />}
      filters={
        <>
          <Chip isOn={mode === 'today'} onChoose={() => setMode('today')}>
            Today by stage
          </Chip>
          <Chip isOn={mode === 'all'} onChoose={() => setMode('all')}>
            All days
          </Chip>
          <FilterDivider />
          {payments.map(([value, label]) => (
            <Chip key={value} isOn={filter === value} onChoose={() => setFilter(value)}>
              {label}
            </Chip>
          ))}
          <div className={styles['find']}>
            <TextField
              label="Find an order"
              isLabelHidden
              look="pill"
              placeholder="Find by number, phone or dish"
              maxLength={40}
              value={query}
              onChange={(typed) => {
                setQuery(typed);
                setMode('all');
              }}
            />
          </div>
        </>
      }
    >
      {mode === 'all' && <OrderList search={search} {...buttons} />}
      {mode === 'today' && board.problem !== null && (
        <ProblemMessage text={board.problem} onRetry={() => void board.reload()} />
      )}
      {mode === 'today' && !board.value && board.problem === null && <LoadingMessage />}
      {mode === 'today' && board.value && <OrderColumns board={board.value} filter={filter} {...buttons} />}

      {panel?.kind === 'papers' && <PapersDialog order={panel.order} onClose={close} />}
      {panel?.kind === 'edit' && (
        <EditOrder
          order={panel.order}
          onSave={actions.save}
          onDelete={() => setPanel({ kind: 'delete', order: panel.order })}
          onClose={close}
        />
      )}
      {(panel?.kind === 'cancel' || panel?.kind === 'delete') && (
        <ReasonDialog
          order={panel.order}
          step={panel.kind}
          onClose={close}
          onConfirm={async (reason) => {
            const run = panel.kind === 'delete' ? actions.remove : actions.cancel;
            const problem = await run(panel.order, reason);
            if (problem === null) close();
            return problem;
          }}
        />
      )}
    </Screen>
  );
}

/** Money still to take and money taken. Cancelled orders count for neither. */
function Money({ counts }: { readonly counts: readonly StageCount[] }): ReactElement {
  const live = counts.filter((row) => row.stage !== 'cancelled');
  const sum = (rows: readonly StageCount[], amount: (row: StageCount) => number): number =>
    rows.reduce((total, row) => total + amount(row), 0);
  const unpaid = live.filter((row) => !row.isPaid);
  const paid = live.filter((row) => row.isPaid);
  return (
    <div className={styles['money']}>
      <p className={styles['due']}>
        {sum(unpaid, (row) => row.orders)} unpaid
        <span className={styles['amount']}>
          {formatRupees(toPaisa(sum(unpaid, (row) => row.totalPaisa - row.keptPaisa)))}
        </span>
      </p>
      <p className={styles['taken']}>
        {sum(paid, (row) => row.orders)} paid
        <span className={styles['amount']}>{formatRupees(toPaisa(sum(paid, (row) => row.keptPaisa)))}</span>
      </p>
    </div>
  );
}
