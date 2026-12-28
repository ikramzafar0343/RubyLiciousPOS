'use client';

import { lazy, Suspense, useEffect, type ReactElement } from 'react';
import { classNames, Icon } from '@ruby/design';
import { MenuScreen } from '@/features/sale/MenuScreen';
import { OrderBar } from '@/features/sale/OrderBar';
import { isOpenFor } from '@/shared/navigation/modules';
import { openModule, useView, type View } from '@/shared/navigation/useView';
import { useStaff, useStatus } from '@/shared/phone/PhoneProvider';
import { LoadingScreen } from '@/shared/ui/Loading';
import { ModuleMenu } from './ModuleMenu';
import styles from './Modules.module.css';

// The menu is the first screen. The others load right behind it, before anybody can tap them.
const screens = {
  orders: () => import('@/features/orders/OrdersScreen'),
  order: () => import('@/features/sale/OrderSheet'),
  phone: () => import('@/features/settings/ThisPhone'),
  products: () => import('@/features/products/ProductsScreen'),
  stock: () => import('@/features/stock/StockScreen'),
  dashboard: () => import('@/features/dashboard/DashboardScreen'),
  shift: () => import('@/features/shifts/ShiftScreen'),
  staff: () => import('@/features/staff/StaffScreen'),
  activity: () => import('@/features/activity/ActivityScreen'),
  settings: () => import('@/features/settings/SettingsScreen'),
};
const OrdersScreen = lazy(screens.orders);
const OrderSheet = lazy(screens.order);
const ThisPhone = lazy(screens.phone);
const ProductsScreen = lazy(screens.products);
const StockScreen = lazy(screens.stock);
const DashboardScreen = lazy(screens.dashboard);
const ShiftScreen = lazy(screens.shift);
const StaffScreen = lazy(screens.staff);
const ActivityScreen = lazy(screens.activity);
const SettingsScreen = lazy(screens.settings);

export function Modules(): ReactElement {
  const place = useView();
  const { role } = useStaff();
  // A cashier can sign in while a manager's screen is still in the address.
  const isAllowed = isOpenFor(place.view, role);
  const view = isAllowed ? place.view : 'menu';
  useEffect(() => {
    if (!isAllowed) openModule('menu');
  }, [isAllowed]);
  useEffect(() => void Promise.all(Object.values(screens).map((load) => load())), []);
  return (
    <div className={styles['app']}>
      {/* The menu stays, so its place and search are the same after a look at something else. */}
      <div hidden={view !== 'menu'} className={styles['module']}>
        <MenuScreen />
        <OrderBar />
      </div>
      <Suspense fallback={<LoadingScreen />}>
        {view === 'orders' && <OrdersScreen place={place} />}
        {view === 'order' && <OrderSheet />}
        {view === 'phone' && <ThisPhone />}
        {view === 'products' && <ProductsScreen place={place} />}
        {view === 'stock' && <StockScreen place={place} />}
        {view === 'dashboard' && <DashboardScreen />}
        {view === 'shift' && <ShiftScreen />}
        {view === 'staff' && <StaffScreen place={place} />}
        {view === 'activity' && <ActivityScreen />}
        {view === 'settings' && <SettingsScreen />}
      </Suspense>
      {view !== 'order' && view !== 'phone' && <Navigation view={view} />}
      {place.panel === 'modules' && <ModuleMenu view={view} />}
    </div>
  );
}

/** The two parts that are used all day are always one tap away. */
function Navigation({ view }: { readonly view: View }): ReactElement {
  const { openOrders } = useStatus();
  const tabs = [
    ['menu', 'sale', 'Sale'],
    ['orders', 'orders', 'Orders'],
  ] as const;
  return (
    <nav aria-label="Modules" className={styles['nav']}>
      {tabs.map(([target, icon, name]) => (
        <button
          key={target}
          type="button"
          aria-current={view === target ? 'page' : undefined}
          className={classNames(styles['tab'], view === target && styles['on'])}
          onClick={() => view !== target && openModule(target)}
        >
          <Icon name={icon} />
          {name}
          {target === 'orders' && openOrders > 0 && (
            <span aria-label={`${openOrders} open`} role="img" className={styles['badge']}>
              {openOrders}
            </span>
          )}
        </button>
      ))}
    </nav>
  );
}
