'use client';

import { useCallback, useDeferredValue, useMemo, useState, type ReactElement } from 'react';
import type { MenuItem } from '@ruby/desktop-backend/bridge';
import { TextField } from '@ruby/design';
import { areLinesLocked } from '@/shared/cart/cart';
import { useCartActions, useCartState } from '@/shared/cart/CartProvider';
import { countText } from '@/shared/format/text';
import { groupByHeading, itemsIn, matches } from '@/shared/menu/menuLists';
import { useMenu } from '@/shared/menu/MenuProvider';
import { EmptyMessage, LoadingMessage, ProblemMessage } from '@/shared/ui/Message';
import { ScrollArea, Screen } from '@/shared/ui/Screen';
import { CategoryBar } from './CategoryBar';
import { DishCard } from './DishCard';
import { OrderPanel } from './OrderPanel';
import styles from './SaleScreen.module.css';
import { useSaleKeys } from './useSaleKeys';

const everything = 'All';

export function SaleScreen(): ReactElement {
  const { items, problem, reload } = useMenu();
  const { cart, finished } = useCartState();
  const { add } = useCartActions();
  const [category, setCategory] = useState(everything);
  const [query, setQuery] = useState('');
  const [openItemId, setOpenItemId] = useState<string | null>(null);
  const searched = useDeferredValue(query.trim());
  useSaleKeys();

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
  const addFirst = (): void => {
    // The list on the screen may be a moment behind a fast typist, so Enter uses exactly what is typed.
    const typed = query.trim();
    const canBeSold = (item: MenuItem): boolean => item.isOnSale && item.prices.some((price) => price !== null);
    const first =
      typed === ''
        ? undefined
        : groupByHeading((items ?? []).filter((item) => matches(item, typed)))
            .flatMap(([, dishes]) => dishes)
            .find(canBeSold);
    if (!first) return;
    const sizes = first.prices.flatMap((price, index) => (price === null ? [] : [index]));
    choose(first, sizes.length === 1 ? (sizes[0] ?? null) : null);
  };

  const title = searched !== '' ? 'Search results' : category === everything ? 'Full menu' : category;
  return (
    <>
      <Screen
        title={title}
        subtitle={countText(shown.length, 'item', 'items')}
        tools={
          <form
            role="search"
            className={styles['search']}
            onSubmit={(event) => {
              event.preventDefault();
              addFirst();
            }}
          >
            <TextField
              id="menu-search"
              label="Search menu (F2)"
              isLabelHidden
              look="pill"
              placeholder="Search menu"
              title="F2 jumps here. Enter adds the first dish."
              maxLength={60}
              value={query}
              onChange={(typed) => {
                setQuery(typed);
                setOpenItemId(null);
              }}
            />
          </form>
        }
      >
        <CategoryBar
          items={items ?? []}
          chosen={searched === '' ? category : null}
          onChoose={(next) => {
            setCategory(next);
            setQuery('');
            setOpenItemId(null);
          }}
        />
        <ScrollArea>
          {items === null && problem === null && <LoadingMessage />}
          {problem !== null && <ProblemMessage text={problem} onRetry={() => void reload()} />}
          {groups.map(([heading, dishes]) => (
            <section key={heading} className={styles['group']}>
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
        </ScrollArea>
      </Screen>
      <OrderPanel />
    </>
  );
}
