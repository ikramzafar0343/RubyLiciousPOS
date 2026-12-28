'use client';

import { useState, type ReactElement } from 'react';
import type { MenuItem } from '@ruby/mobile-backend/bridge';
import { Button, Chip, Icon, TextField } from '@ruby/design';
import { categoriesOf, countText, itemsIn, matches } from '@ruby/orders';
import { useFeedback } from '@/shared/feedback/ToastProvider';
import { useMenu } from '@/shared/menu/MenuProvider';
import { goBack, goTo, type Place } from '@/shared/navigation/useView';
import { Header } from '@/shared/ui/Header';
import { EmptyMessage, LoadingMessage, ProblemMessage } from '@/shared/ui/Message';
import module from '@/shared/ui/Module.module.css';
import { ProductPanel } from './ProductPanel';
import { ProductRow } from './ProductRow';
import styles from './ProductsScreen.module.css';
import { useProductActions } from './useProductActions';

const close = (): void => goBack('products');

/** The menu as a manager changes it: prices, photos, sold out, new and removed dishes. */
export default function ProductsScreen({ place }: { readonly place: Place }): ReactElement {
  const { items, problem, reload } = useMenu();
  const actions = useProductActions();
  const { warn } = useFeedback();
  const [category, setCategory] = useState<string | null>(null);
  const [typed, setTyped] = useState('');
  const query = typed.trim();
  const all = items ?? [];
  const shown = query === '' ? itemsIn(all, category) : all.filter((item) => matches(item, query));
  const chosen = place.panel === 'edit' ? all.find(({ menuItemId }) => menuItemId === place.recordId) : undefined;
  const soldOut = all.filter((item) => !item.isOnSale).length;

  const choose = (name: string | null): void => {
    setTyped('');
    setCategory(name);
  };
  const save = async (item: MenuItem, before: MenuItem): Promise<void> => {
    const failure = await actions.save(item, before);
    if (failure !== null) warn(failure);
  };

  return (
    <>
      <Header title="Products">
        <div className={module['tools']}>
          <div className={module['find']}>
            <TextField
              label="Search products"
              isLabelHidden
              look="pill"
              placeholder="Search products"
              enterKeyHint="search"
              maxLength={40}
              value={typed}
              onChange={setTyped}
            />
          </div>
          <Button look="ink" onClick={() => goTo('products', 'add')}>
            <Icon name="plus" size={16} weight={2.4} />
            Add product
          </Button>
        </div>
        <div role="group" aria-label="Category" className={module['tabs']}>
          <Chip isOn={category === null && query === ''} onChoose={() => choose(null)}>
            All
          </Chip>
          {categoriesOf(all).map((name) => (
            <Chip key={name} isOn={category === name && query === ''} onChoose={() => choose(name)}>
              {name}
            </Chip>
          ))}
        </div>
      </Header>
      <main key={query === '' ? category : 'search'} className={module['cards']}>
        {problem !== null && <ProblemMessage text={problem} onRetry={() => void reload()} />}
        {!items && problem === null && <LoadingMessage />}
        {items && (
          <p className={styles['count']}>
            {countText(shown.length, 'product', 'products')}
            {shown.length === all.length && `, ${soldOut} sold out`}
          </p>
        )}
        {items && shown.length === 0 && (
          <EmptyMessage>{query === '' ? 'No products here.' : `Nothing on the menu matches “${query}”.`}</EmptyMessage>
        )}
        <ul className={module['rows']}>
          {shown.map((item) => (
            <ProductRow
              key={item.menuItemId}
              item={item}
              onSave={(changed, before) => void save(changed, before)}
              onEdit={() => goTo('products', 'edit', item.menuItemId)}
            />
          ))}
        </ul>
      </main>
      {(place.panel === 'add' || chosen) && (
        <ProductPanel
          key={chosen?.menuItemId ?? 'new'}
          item={chosen ?? null}
          category={category ?? 'Burgers'}
          actions={actions}
          onClose={close}
        />
      )}
    </>
  );
}
