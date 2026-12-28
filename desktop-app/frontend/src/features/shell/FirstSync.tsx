'use client';

import type { ReactElement } from 'react';
import { useStatus } from '@/shared/counter/CounterProvider';
import styles from './Forms.module.css';

/** A PC that was just set up first reads the staff list from the cloud. It keeps trying by itself. */
export function FirstSync(): ReactElement {
  const { sync, restaurantName } = useStatus();
  return (
    <div className={styles['form']}>
      <h2 className={styles['title']}>Getting the staff list</h2>
      <p role="status" className={styles['help']}>
        {sync.connection === 'offline'
          ? 'The cloud cannot be reached. Check the internet. This PC tries again by itself.'
          : `This PC is connected to ${restaurantName ?? 'your restaurant'}. This takes a few seconds.`}
      </p>
    </div>
  );
}
