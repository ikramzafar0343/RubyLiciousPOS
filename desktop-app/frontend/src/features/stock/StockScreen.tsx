'use client';

import { useState, type ReactElement } from 'react';
import { stockLevel } from '@ruby/business-rules';
import type { StockItem } from '@ruby/desktop-backend/bridge';
import { Button, Chip, Icon } from '@ruby/design';
import { useStatus } from '@/shared/counter/CounterProvider';
import { useRead } from '@/shared/counter/useRead';
import { useFeedback } from '@/shared/feedback/ToastProvider';
import { EmptyMessage, LoadingMessage, ProblemMessage } from '@/shared/ui/Message';
import { Screen, ScrollArea } from '@/shared/ui/Screen';
import { StockPanel } from './StockPanel';
import { StockRow } from './StockRow';
import styles from './StockScreen.module.css';
import { useStockActions } from './useStockActions';

const filters = [
  ['all', 'All items'],
  ['low', 'Running low'],
  ['out', 'Out of stock'],
] as const;

export function StockScreen(): ReactElement {
  const { sync } = useStatus();
  const { value: items, problem, reload } = useRead('readStock', null, sync.feedPosition);
  const actions = useStockActions(reload);
  const { warn } = useFeedback();
  const [filter, setFilter] = useState<'all' | 'low' | 'out'>('all');
  const [panel, setPanel] = useState<{ readonly item: StockItem | null } | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const shown = (items ?? []).filter(
    (item) => filter === 'all' || stockLevel(item.amount, item.reorderBelow) === filter,
  );

  const move = async (item: StockItem, changeAmount: number): Promise<void> => {
    setIsBusy(true);
    const failure = await actions.move(item, changeAmount);
    setIsBusy(false);
    if (failure !== null) warn(failure);
  };

  return (
    <Screen
      title="Stock"
      subtitle="Count your kitchen here. Selling a dish does not change these amounts."
      tools={
        <>
          {filters.map(([value, label]) => (
            <Chip key={value} isOn={filter === value} onChoose={() => setFilter(value)}>
              {label}
            </Chip>
          ))}
          <Button look="ink" size="medium" onClick={() => setPanel({ item: null })}>
            <Icon name="plus" size={16} weight={2.4} />
            Add item
          </Button>
        </>
      }
    >
      {problem !== null && <ProblemMessage text={problem} onRetry={() => void reload()} />}
      {!items && problem === null && <LoadingMessage />}
      {items && shown.length === 0 && (
        <EmptyMessage>
          {items.length === 0 ? 'No stock items yet. Add the first one, such as cheese or buns.' : 'Nothing here.'}
        </EmptyMessage>
      )}
      {shown.length > 0 && (
        <ScrollArea>
          <ul className={styles['rows']}>
            {shown.map((item) => (
              <StockRow
                key={item.stockItemId}
                item={item}
                isBusy={isBusy}
                onMove={(changeAmount) => void move(item, changeAmount)}
                onEdit={() => setPanel({ item })}
              />
            ))}
          </ul>
        </ScrollArea>
      )}
      {panel && <StockPanel item={panel.item} actions={actions} onClose={() => setPanel(null)} />}
    </Screen>
  );
}
