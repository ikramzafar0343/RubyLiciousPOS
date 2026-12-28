'use client';

import type { ReactElement } from 'react';
import styles from '@/features/login/Welcome.module.css';
import { useStatus } from '@/shared/phone/PhoneProvider';
import { isAndroidApp } from '@/shared/phone/androidApp';
import { useIsOfflineBroken } from '@/shared/update/appUpdate';

const enoughMegabytes = 200;

/** What could make this phone lose orders or stop working without internet (PWA-10, PWA-11). */
export function StorageNotes(): ReactElement | null {
  const { storage } = useStatus();
  const isOfflineBroken = useIsOfflineBroken();
  const notes = [
    storage.freeMegabytes !== null && storage.freeMegabytes < enoughMegabytes
      ? `Only ${storage.freeMegabytes} MB are free on this phone. Delete photos or videos soon, or orders cannot be saved.`
      : null,
    storage.isProtected
      ? null
      : isAndroidApp()
        ? 'Android may delete the data of this app when the phone is almost full. Keep enough space free.'
        : 'Chrome does not promise to keep the data of this app. Install the app from the Chrome menu, and keep the internet on so orders sync quickly.',
    isOfflineBroken
      ? 'The app could not be kept on this phone, so it may not open without internet. Close it and open it again.'
      : null,
  ].filter((note) => note !== null);
  if (notes.length === 0) return null;
  return (
    <div role="status" className={styles['notes']}>
      {notes.map((note) => (
        <p key={note} className={styles['warning']}>
          {note}
        </p>
      ))}
    </div>
  );
}
