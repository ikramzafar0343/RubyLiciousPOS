'use client';

import { createContext, useContext, useMemo, type ReactElement, type ReactNode } from 'react';
import type { MenuItem } from '@ruby/desktop-backend/bridge';
import { useStatus } from '@/shared/counter/CounterProvider';
import { useRead } from '@/shared/counter/useRead';

export interface Menu {
  /** Null until it was read for the first time. */
  readonly items: readonly MenuItem[] | null;
  readonly problem: string | null;
  readonly reload: () => Promise<void>;
  readonly find: (menuItemId: string) => MenuItem | undefined;
}

const MenuContext = createContext<Menu | null>(null);

export function MenuProvider({ children }: { readonly children: ReactNode }): ReactElement {
  const { sync } = useStatus();
  const { value: items, problem, reload } = useRead('readMenu', null, sync.feedPosition);
  const menu = useMemo<Menu>(() => {
    const byId = new Map((items ?? []).map((item) => [item.menuItemId, item]));
    return { items, problem, reload, find: (menuItemId) => byId.get(menuItemId) };
  }, [items, problem, reload]);
  return <MenuContext value={menu}>{children}</MenuContext>;
}

export function useMenu(): Menu {
  const menu = useContext(MenuContext);
  if (!menu) throw new Error('The menu is not available here');
  return menu;
}
