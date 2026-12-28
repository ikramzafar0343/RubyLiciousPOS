'use client';

import { useState, type ReactElement } from 'react';
import { stockLevel } from '@ruby/business-rules';
import type { StockItem } from '@ruby/mobile-backend/bridge';
import { Button, Chip, Icon } from '@ruby/design';
import { useFeedback } from '@/shared/feedback/ToastProvider';
import { goBack, goTo, type Place } from '@/shared/navigation/useView';
import { useStatus } from '@/shared/phone/PhoneProvider';
import { useRead } from '@/shared/phone/useRead';
import { Header } from '@/shared/ui/Header';
import { EmptyMessage, LoadingMessage, ProblemMessage } from '@/shared/ui/Message';
import module from '@/shared/ui/Module.module.css';
import { StockPanel } from './StockPanel';
import { StockRow } from './StockRow';
import styles from './StockScreen.module.css';
import { useStockActions } from './useStockActions';

const filters = [
  ['all', 'All items'],
  ['low', 'Running low'],
  ['out', 'Out of stock'],
] as const;
const close = (): void => goBack('stock');

export default function StockScreen({ place }: { readonly place: Place }): ReactElement {
  const { sync } = useStatus();
  const { value: items, problem, reload } = useRead('readStock', null, sync.feedPosition);
  const actions = useStockActions(reload);
  const { warn } = useFeedback();
  const [filter, setFilter] = useState<'all' | 'low' | 'out'>('all');
  const [isBusy, setIsBusy] = useState(false);
  const shown = (items ?? []).filter(
    (item) => filter === 'all' || stockLevel(item.amount, item.reorderBelow) === filter,
  );
  const chosen = place.panel === 'edit' ? items?.find((item) => item.stockItemId === place.recordId) : undefined;

  const move = async (item: StockItem, changeAmount: number): Promise<void> => {
    setIsBusy(true);
    const failure = await actions.move(item, changeAmount);
    setIsBusy(false);
    if (failure !== null) warn(failure);
  };

  return (
    <>
      <Header title="Stock">
        <div role="group" aria-label="Filter" className={module['tabs']}>
          {filters.map(([value, label]) => (
            <Chip key={value} isOn={filter === value} onChoose={() => setFilter(value)}>
              {label}
            </Chip>
          ))}
        </div>
      </Header>
      <main key={filter} className={module['cards']}>
        <div className={styles['intro']}>
          <p className={styles['help']}>Count your kitchen here. Selling a dish does not change these amounts.</p>
          <Button look="ink" onClick={() => goTo('stock', 'add')}>
            <Icon name="plus" size={16} weight={2.4} />
            Add item
          </Button>
        </div>
        {problem !== null && <ProblemMessage text={problem} onRetry={() => void reload()} />}
        {!items && problem === null && <LoadingMessage />}
        {items && shown.length === 0 && (
          <EmptyMessage>
            {items.length === 0 ? 'No stock items yet. Add the first one, such as cheese or buns.' : 'Nothing here.'}
          </EmptyMessage>
        )}
        <ul className={module['rows']}>
          {shown.map((item) => (
            <StockRow
              key={item.stockItemId}
              item={item}
              isBusy={isBusy}
              onMove={(changeAmount) => void move(item, changeAmount)}
              onEdit={() => goTo('stock', 'edit', item.stockItemId)}
            />
          ))}
        </ul>
      </main>
      {(place.panel === 'add' || chosen) && (
        <StockPanel key={chosen?.stockItemId ?? 'new'} item={chosen ?? null} actions={actions} onClose={close} />
      )}
    </>
  );
}
