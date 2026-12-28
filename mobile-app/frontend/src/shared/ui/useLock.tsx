'use client';

import { useState, type ReactElement } from 'react';
import { Button, Dialog } from '@ruby/design';
import { countText } from '@ruby/orders';
import { openModule } from '@/shared/navigation/useView';
import { ask } from '@/shared/phone/bridge';
import { useStatus } from '@/shared/phone/PhoneProvider';
import styles from './useLock.module.css';

const lock = (): void => {
  openModule('menu');
  void ask('signOut', null);
};

/** Locks at once. Only orders that still wait for the internet need a word first (PWA-19). */
export function useLock(): { readonly press: () => void; readonly question: ReactElement | null } {
  const { sync } = useStatus();
  const [isAsking, setIsAsking] = useState(false);
  return {
    press: () => {
      if (sync.waiting > 0 && sync.connection !== 'none') setIsAsking(true);
      else lock();
    },
    question: isAsking ? (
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
    ) : null,
  };
}
