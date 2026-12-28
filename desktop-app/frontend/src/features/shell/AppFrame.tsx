'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, type ReactElement, type ReactNode } from 'react';
import { classNames, HatPattern, Icon, type IconName } from '@ruby/design';
import { ask } from '@/shared/counter/bridge';
import { useStaff, useStatus } from '@/shared/counter/CounterProvider';
import { initialsOf } from '@/shared/format/text';
import styles from './AppFrame.module.css';

interface Module {
  readonly path: string;
  readonly name: string;
  readonly icon: IconName;
  readonly isForManagers?: boolean;
}

const modules: readonly Module[] = [
  { path: '/sale/', name: 'Sale', icon: 'sale' },
  { path: '/orders/', name: 'Orders', icon: 'orders' },
  { path: '/products/', name: 'Products', icon: 'products', isForManagers: true },
  { path: '/stock/', name: 'Stock', icon: 'stock' },
  { path: '/dashboard/', name: 'Dashboard', icon: 'dashboard', isForManagers: true },
  { path: '/shift/', name: 'Shift', icon: 'shift' },
  { path: '/settings/', name: 'Settings', icon: 'settings', isForManagers: true },
];

export function AppFrame({ children }: { readonly children: ReactNode }): ReactElement {
  const { name, role } = useStaff();
  const { openOrders } = useStatus();
  const path = usePathname();
  const router = useRouter();
  const allowed = modules.filter((module) => role === 'manager' || module.isForManagers !== true);
  const isAllowed = allowed.some((module) => path.startsWith(module.path));

  // A cashier can sign in while a manager's screen is still open behind the lock.
  useEffect(() => {
    if (!isAllowed) router.replace('/sale/');
  }, [isAllowed, router]);

  return (
    <div className={styles['frame']}>
      <nav aria-label="Modules" className={styles['rail']}>
        <HatPattern />
        <img src="/logo.webp" alt="Ruby Licious" className={styles['logo']} />
        {allowed.map((module) => {
          const isHere = path.startsWith(module.path);
          return (
            <Link
              key={module.path}
              href={module.path}
              aria-current={isHere ? 'page' : undefined}
              className={classNames(styles['module'], isHere && styles['here'])}
            >
              <span className={styles['icon']}>
                <Icon name={module.icon} size={28} weight={1.5} />
              </span>
              {module.name}
              {module.path === '/orders/' && openOrders > 0 && (
                <span aria-label={`${openOrders} open`} className={styles['badge']}>
                  {openOrders > 99 ? '99+' : openOrders}
                </span>
              )}
            </Link>
          );
        })}
        <button type="button" onClick={() => void ask('signOut', null)} className={styles['lock']}>
          <span aria-hidden="true" className={styles['person']}>
            {initialsOf(name)}
          </span>
          <span className={styles['name']}>{name}</span>
          <span className={styles['lockWord']}>Lock</span>
        </button>
      </nav>
      {isAllowed && children}
    </div>
  );
}
