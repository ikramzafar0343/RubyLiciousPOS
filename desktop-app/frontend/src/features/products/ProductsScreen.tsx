'use client';

import { useState, type ReactElement } from 'react';
import type { MenuItem } from '@ruby/desktop-backend/bridge';
import { Button, Chip, Icon, TextField } from '@ruby/design';
import { useFeedback } from '@/shared/feedback/ToastProvider';
import { countText } from '@/shared/format/text';
import { categoriesOf, itemsIn, matches } from '@/shared/menu/menuLists';
import { useMenu } from '@/shared/menu/MenuProvider';
import { EmptyMessage, LoadingMessage, ProblemMessage } from '@/shared/ui/Message';
import { Screen, ScrollArea } from '@/shared/ui/Screen';
import { ProductPanel } from './ProductPanel';
import { ProductRow } from './ProductRow';
import styles from './ProductsScreen.module.css';
import { useProductActions } from './useProductActions';

export function ProductsScreen(): ReactElement {
  const { items, problem, reload } = useMenu();
  const actions = useProductActions();
  const { warn } = useFeedback();
  const [category, setCategory] = useState<string | null>(null);
  const [typed, setTyped] = useState('');
  const [panel, setPanel] = useState<{ readonly item: MenuItem | null } | null>(null);
  const query = typed.trim();
  const all = items ?? [];
  const shown = query === '' ? itemsIn(all, category) : all.filter((item) => matches(item, query));

  const warnIfAny = (failure: string | null): void => {
    if (failure !== null) warn(failure);
  };
  const choose = (name: string | null): void => {
    setTyped('');
    setCategory(name);
  };
  const save = (item: MenuItem, before: MenuItem): void => void actions.save(item, before).then(warnIfAny);
  const remove = (item: MenuItem): void => void actions.remove(item).then(warnIfAny);
  const soldOut = all.filter((item) => !item.isOnSale).length;

  return (
    <Screen
      title="Products"
      subtitle={items ? `${countText(all.length, 'product', 'products')}, ${soldOut} sold out` : ''}
      tools={
        <>
          <div className={styles['find']}>
            <TextField
              label="Search menu"
              isLabelHidden
              look="pill"
              placeholder="Search menu"
              maxLength={40}
              value={typed}
              onChange={setTyped}
            />
          </div>
          <Button look="ink" size="medium" onClick={() => setPanel({ item: null })}>
            <Icon name="plus" size={16} weight={2.4} />
            Add product
          </Button>
        </>
      }
      filters={
        <>
          <Chip isOn={category === null && query === ''} onChoose={() => choose(null)}>
            All
          </Chip>
          {categoriesOf(all).map((name) => (
            <Chip key={name} isOn={category === name && query === ''} onChoose={() => choose(name)}>
              {name}
            </Chip>
          ))}
        </>
      }
    >
      {problem !== null && <ProblemMessage text={problem} onRetry={() => void reload()} />}
      {!items && problem === null && <LoadingMessage />}
      {items && shown.length === 0 && (
        <EmptyMessage>{query === '' ? 'No products here.' : `Nothing on the menu matches “${query}”.`}</EmptyMessage>
      )}
      {shown.length > 0 && (
        <ScrollArea>
          <ul className={styles['rows']}>
            {shown.map((item) => (
              <ProductRow
                key={item.menuItemId}
                item={item}
                onSave={save}
                onEdit={(chosen) => setPanel({ item: chosen })}
                onRemove={remove}
              />
            ))}
          </ul>
        </ScrollArea>
      )}
      {panel && (
        <ProductPanel
          item={panel.item}
          category={category ?? 'Burgers'}
          actions={actions}
          onClose={() => setPanel(null)}
        />
      )}
    </Screen>
  );
}
