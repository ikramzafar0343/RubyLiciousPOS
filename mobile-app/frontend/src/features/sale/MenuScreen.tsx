'use client';

import { useCallback, useDeferredValue, useMemo, useState, type ReactElement } from 'react';
import { TextField } from '@ruby/design';
import type { MenuItem } from '@ruby/mobile-backend/bridge';
import { areLinesLocked, groupByHeading, itemsIn, matches } from '@ruby/orders';
import { useCartActions, useCartState } from '@/shared/cart/CartProvider';
import { useMenu } from '@/shared/menu/MenuProvider';
import { Header } from '@/shared/ui/Header';
import { EmptyMessage, LoadingMessage, ProblemMessage } from '@/shared/ui/Message';
import { CategoryBar } from './CategoryBar';
import { DishCard } from './DishCard';
import styles from './MenuScreen.module.css';

const everything = 'All';

export function MenuScreen(): ReactElement {
  const { items, problem, reload } = useMenu();
  const { cart, finished } = useCartState();
  const { add } = useCartActions();
  const [category, setCategory] = useState(everything);
  const [query, setQuery] = useState('');
  const [openItemId, setOpenItemId] = useState<string | null>(null);
  const searched = useDeferredValue(query.trim());

  const shown = useMemo(() => {
    if (searched !== '') return (items ?? []).filter((item) => matches(item, searched));
    return itemsIn(items ?? [], category === everything ? null : category);
  }, [items, searched, category]);
  const groups = useMemo(() => groupByHeading(shown), [shown]);
  const inCart = useMemo(() => {
    const counts = new Map<string, number>();
    if (!cart || finished || areLinesLocked(cart)) return counts;
    for (const line of cart.lines) counts.set(line.menuItemId, (counts.get(line.menuItemId) ?? 0) + line.quantity);
    return counts;
  }, [cart, finished]);

  const choose = useCallback(
    (item: MenuItem, sizeIndex: number | null) => {
      if (sizeIndex !== null) add(item, sizeIndex);
      setOpenItemId(sizeIndex === null ? item.menuItemId : null);
    },
    [add],
  );
  const closeSizes = useCallback(() => setOpenItemId(null), []);

  return (
    <>
      <Header title={searched !== '' ? 'Search results' : category === everything ? 'Full menu' : category}>
        <form
          role="search"
          className={styles['search']}
          onSubmit={(event) => {
            event.preventDefault();
            // Closes the keyboard, so the dishes can be seen.
            if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
          }}
        >
          <TextField
            label="Search menu"
            isLabelHidden
            look="normal"
            placeholder="Search menu"
            enterKeyHint="search"
            maxLength={60}
            value={query}
            onChange={(typed) => {
              setQuery(typed);
              setOpenItemId(null);
            }}
          />
        </form>
        <CategoryBar
          items={items ?? []}
          chosen={searched === '' ? category : null}
          onChoose={(next) => {
            setCategory(next);
            setQuery('');
            setOpenItemId(null);
          }}
        />
      </Header>
      {/* A new list starts at its top. */}
      <main key={searched === '' ? category : 'search'} className={styles['list']}>
        {items === null && problem === null && <LoadingMessage />}
        {problem !== null && <ProblemMessage text={problem} onRetry={() => void reload()} />}
        {groups.map(([heading, dishes]) => (
          <section key={heading} aria-label={heading} className={styles['group']}>
            <div className={styles['heading']}>
              <h2 className={styles['headingName']}>{heading}</h2>
              <span className={styles['headingCount']}>{dishes.length}</span>
              <span aria-hidden="true" className={styles['rule']} />
            </div>
            <div className={styles['cards']}>
              {dishes.map((item) => (
                <DishCard
                  key={item.menuItemId}
                  item={item}
                  inCart={inCart.get(item.menuItemId) ?? 0}
                  isOpen={openItemId === item.menuItemId}
                  onChoose={choose}
                  onClose={closeSizes}
                />
              ))}
            </div>
          </section>
        ))}
        {items !== null && shown.length === 0 && (
          <EmptyMessage>
            {searched === '' ? 'No products here yet.' : `Nothing on the menu matches “${searched}”.`}
          </EmptyMessage>
        )}
      </main>
    </>
  );
}
