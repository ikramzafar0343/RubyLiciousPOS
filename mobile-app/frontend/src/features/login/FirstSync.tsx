'use client';

import type { ReactElement } from 'react';
import { useStatus } from '@/shared/phone/PhoneProvider';
import styles from './Welcome.module.css';

/** A phone that was just set up first reads the staff list. It keeps trying by itself. */
export function FirstSync(): ReactElement {
  const { sync, phase } = useStatus();
  if (phase === 'noStaff') {
    return (
      <div role="status" className={styles['form']}>
        <h2 className={styles['title']}>Add the staff first</h2>
        <p className={styles['help']}>
          Your restaurant has no staff yet. A manager adds them in the counter app, in Settings. They then appear here
          by themselves.
        </p>
      </div>
    );
  }
  return (
    <div className={styles['form']}>
      <h2 className={styles['title']}>Getting the staff list</h2>
      <p role="status" className={styles['help']}>
        {sync.connection === 'offline'
          ? 'The cloud cannot be reached. Check the internet. This phone tries again by itself.'
          : 'This phone is connected to your restaurant. This takes a few seconds.'}
      </p>
    </div>
  );
}
