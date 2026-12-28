'use client';

import type { ReactElement, ReactNode } from 'react';
import { classNames, Icon } from '@ruby/design';
import { initialsOf } from '@ruby/orders';
import { goTo, useView } from '@/shared/navigation/useView';
import { useStaff, useStatus } from '@/shared/phone/PhoneProvider';
import styles from './Header.module.css';
import { useLock } from './useLock';

interface HeaderProps {
  readonly title: string;
  readonly children?: ReactNode;
}

/** The top of every part of the app: the side menu, its name, the lock and the true state of the phone. */
export function Header({ title, children }: HeaderProps): ReactElement {
  const { view } = useView();
  return (
    <header className={styles['header']}>
      <div className={styles['top']}>
        <button
          type="button"
          aria-label="Open menu"
          aria-haspopup="dialog"
          className={styles['menu']}
          onClick={() => goTo(view, 'modules')}
        >
          <Icon name="menu" size={24} weight={1.8} />
        </button>
        <h1 className={styles['title']}>{title}</h1>
        <LockButton />
        <ConnectionPill />
      </div>
      {children}
    </header>
  );
}

function LockButton(): ReactElement {
  const { name } = useStaff();
  const { press, question } = useLock();
  return (
    <>
      <button
        type="button"
        aria-label={`Lock, ${name}, ${initialsOf(name)}`}
        className={styles['person']}
        onClick={press}
      >
        {initialsOf(name)}
      </button>
      {question}
    </>
  );
}

/** Always shows if the cloud can be reached and how much waits for it (UI-12). */
function ConnectionPill(): ReactElement {
  const { sync, printer } = useStatus();
  const isOnline = sync.connection === 'online';
  const name = { none: 'This phone', online: 'Online', offline: 'Offline', connecting: 'Connecting' }[sync.connection];
  // Without a cloud nothing waits: the phone itself is the place where everything is kept.
  const waiting = sync.connection === 'none' ? 0 : sync.waiting;
  const mustCheck = sync.needsReview > 0 || printer.toCheck > 0;
  const label = [
    name,
    waiting > 0 ? `${waiting} waiting to sync` : '',
    printer.toCheck > 0 ? 'Check printer' : '',
    sync.needsReview > 0 ? 'Needs review' : '',
  ].filter((part) => part !== '');
  return (
    <button
      type="button"
      aria-label={`${label.join(', ')}. Open this phone`}
      className={classNames(styles['pill'], mustCheck && styles['check'])}
      onClick={() => goTo('phone')}
    >
      <span aria-hidden="true" className={classNames(styles['dot'], isOnline && styles['on'])} />
      {mustCheck ? 'Check' : name}
      {waiting > 0 && <b className={styles['waiting']}>{waiting}</b>}
    </button>
  );
}
