'use client';

import { useState, type ReactElement, type ReactNode } from 'react';
import { Button, classNames, Dialog } from '@ruby/design';
import { countText, initialsOf } from '@ruby/orders';
import { goTo, replaceWith } from '@/shared/navigation/useView';
import { ask } from '@/shared/phone/bridge';
import { useStaff, useStatus } from '@/shared/phone/PhoneProvider';
import styles from './Header.module.css';

interface HeaderProps {
  readonly title: string;
  readonly children?: ReactNode;
}

export function Header({ title, children }: HeaderProps): ReactElement {
  return (
    <header className={styles['header']}>
      <div className={styles['top']}>
        <img src="/logo.webp" alt="" width={52} height={52} />
        <h1 className={styles['title']}>{title}</h1>
        <LockButton />
        <ConnectionPill />
      </div>
      {children}
    </header>
  );
}

const lock = (): void => {
  replaceWith('menu');
  void ask('signOut', null);
};

/** Locks at once. Only orders that still wait for the internet need a word first (PWA-19). */
function LockButton(): ReactElement {
  const { name } = useStaff();
  const { sync } = useStatus();
  const [isAsking, setIsAsking] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-label={`Lock, ${name}, ${initialsOf(name)}`}
        className={styles['person']}
        onClick={() => (sync.waiting > 0 ? setIsAsking(true) : lock())}
      >
        {initialsOf(name)}
      </button>
      {isAsking && (
        <Dialog title="Lock this phone?" onClose={() => setIsAsking(false)}>
          <div className={styles['ask']}>
            <p>
              {countText(sync.waiting, 'change is', 'changes are')} saved on this phone and not synced yet. Locking
              deletes nothing. They sync when the app is open and the internet works.
            </p>
            <div className={styles['buttons']}>
              <Button size="large" isWide onClick={() => setIsAsking(false)}>
                Stay
              </Button>
              <Button look="ink" size="large" isWide onClick={lock}>
                Lock
              </Button>
            </div>
          </div>
        </Dialog>
      )}
    </>
  );
}

/** Always shows if the cloud can be reached and how much waits for it (UI-12). */
function ConnectionPill(): ReactElement {
  const { sync, printer } = useStatus();
  const isOnline = sync.connection === 'online';
  const name = { online: 'Online', offline: 'Offline', connecting: 'Connecting' }[sync.connection];
  const mustCheck = sync.needsReview > 0 || printer.toCheck > 0;
  const label = [
    name,
    sync.waiting > 0 ? `${sync.waiting} waiting to sync` : '',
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
      {sync.waiting > 0 && <b className={styles['waiting']}>{sync.waiting}</b>}
    </button>
  );
}
