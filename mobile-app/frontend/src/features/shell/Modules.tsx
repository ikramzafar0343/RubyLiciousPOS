'use client';

import { lazy, Suspense, useEffect, type ReactElement } from 'react';
import { classNames, Icon } from '@ruby/design';
import { MenuScreen } from '@/features/sale/MenuScreen';
import { OrderBar } from '@/features/sale/OrderBar';
import { goBack, goTo, useView } from '@/shared/navigation/useView';
import { useStatus } from '@/shared/phone/PhoneProvider';
import { LoadingMessage } from '@/shared/ui/Message';
import styles from './Modules.module.css';

// The menu is the first screen. The others load right behind it, before anybody can tap them.
const loadOrders = () => import('@/features/orders/OrdersScreen');
const loadSheet = () => import('@/features/sale/OrderSheet');
const loadThisPhone = () => import('@/features/settings/ThisPhone');
const OrdersScreen = lazy(loadOrders);
const OrderSheet = lazy(loadSheet);
const ThisPhone = lazy(loadThisPhone);

export function Modules(): ReactElement {
  const place = useView();
  useEffect(() => void Promise.all([loadOrders(), loadSheet(), loadThisPhone()]), []);
  const isList = place.view === 'menu' || place.view === 'orders';
  return (
    <div className={styles['app']}>
      {/* The menu stays, so its place and search are the same after a look at something else. */}
      <div hidden={place.view !== 'menu'} className={styles['module']}>
        <MenuScreen />
        <OrderBar />
      </div>
      <Suspense fallback={<LoadingMessage />}>
        {place.view === 'orders' && <OrdersScreen place={place} />}
        {place.view === 'order' && <OrderSheet />}
        {place.view === 'phone' && <ThisPhone />}
      </Suspense>
      {isList && <Navigation isOrders={place.view === 'orders'} />}
    </div>
  );
}

function Navigation({ isOrders }: { readonly isOrders: boolean }): ReactElement {
  const { openOrders } = useStatus();
  return (
    <nav aria-label="Modules" className={styles['nav']}>
      <button
        type="button"
        aria-current={isOrders ? undefined : 'page'}
        className={classNames(styles['tab'], !isOrders && styles['on'])}
        onClick={() => isOrders && goBack('menu')}
      >
        <Icon name="sale" />
        Sale
      </button>
      <button
        type="button"
        aria-current={isOrders ? 'page' : undefined}
        className={classNames(styles['tab'], isOrders && styles['on'])}
        onClick={() => !isOrders && goTo('orders')}
      >
        <Icon name="orders" />
        Orders
        {openOrders > 0 && (
          <span aria-label={`${openOrders} open`} role="img" className={styles['badge']}>
            {openOrders}
          </span>
        )}
      </button>
    </nav>
  );
}
