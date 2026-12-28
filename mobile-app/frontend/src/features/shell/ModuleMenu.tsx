'use client';

import type { ReactElement } from 'react';
import { classNames, HatPattern, Icon, IconButton, SideMenu } from '@ruby/design';
import { initialsOf } from '@ruby/orders';
import { modulesFor } from '@/shared/navigation/modules';
import { goBack, openModule, type View } from '@/shared/navigation/useView';
import { useStaff, useStatus } from '@/shared/phone/PhoneProvider';
import { useLock } from '@/shared/ui/useLock';
import styles from './ModuleMenu.module.css';

/** Every part of the app that this person may open, who is signed in, and the lock. */
export function ModuleMenu({ view }: { readonly view: View }): ReactElement {
  const { name, role } = useStaff();
  const { openOrders } = useStatus();
  const { press, question } = useLock();
  const close = (): void => goBack(view);
  return (
    <SideMenu title="Menu" onClose={close}>
      <div className={styles['menu']}>
        <HatPattern />
        <header className={styles['top']}>
          <img src="/logo.webp" alt="" width={64} height={64} />
          <div className={styles['brand']}>
            <p className={styles['name']}>Ruby Licious</p>
            <p className={styles['promise']}>We serve better</p>
          </div>
          <IconButton label="Close menu" onClick={close}>
            <Icon name="close" />
          </IconButton>
        </header>
        <nav aria-label="All parts" className={styles['modules']}>
          {modulesFor(role).map((module) => (
            <button
              key={module.view}
              type="button"
              aria-current={module.view === view ? 'page' : undefined}
              className={classNames(styles['module'], module.view === view && styles['here'])}
              onClick={() => (module.view === view ? close() : openModule(module.view))}
            >
              <Icon name={module.icon} size={24} />
              <span className={styles['word']}>{module.name}</span>
              {module.view === 'orders' && openOrders > 0 && (
                <span aria-label={`${openOrders} open`} role="img" className={styles['badge']}>
                  {openOrders > 99 ? '99+' : openOrders}
                </span>
              )}
            </button>
          ))}
        </nav>
        <footer className={styles['bottom']}>
          <div className={styles['person']}>
            <span aria-hidden="true" className={styles['initials']}>
              {initialsOf(name)}
            </span>
            <div className={styles['who']}>
              <p className={styles['staff']}>{name}</p>
              <p className={styles['role']}>{role === 'manager' ? 'Manager' : 'Cashier'}</p>
            </div>
            <button type="button" aria-label="Lock this phone" className={styles['lock']} onClick={press}>
              <Icon name="lock" size={18} />
              Lock
            </button>
          </div>
          <p className={styles['version']}>Version {process.env['appVersion']}</p>
        </footer>
      </div>
      {question}
    </SideMenu>
  );
}
