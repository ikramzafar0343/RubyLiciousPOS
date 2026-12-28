'use client';

import type { ReactElement } from 'react';
import { Button } from '@ruby/design';
import { ask } from '@/shared/phone/bridge';
import { useSubmit } from '@/shared/phone/useSubmit';
import styles from './Welcome.module.css';

/** The first start of the installed Android app. It needs no server, as a counter that works alone. */
export function StartAlone(): ReactElement {
  const { problem, isBusy, submit } = useSubmit(async () => {
    await navigator.storage.persist().catch(() => false);
    return ask('startAlone', null);
  });
  return (
    <form className={styles['form']} onSubmit={submit}>
      <h2 className={styles['title']}>Set up this phone</h2>
      <p className={styles['help']}>
        You can start now without internet. Use a phone with a screen lock. This phone does not see the orders of the
        counter yet.
      </p>
      <p className={styles['help']}>
        Every order is saved only on this phone. Removing the app or clearing its data deletes all orders. Locking the
        phone never does.
      </p>
      {problem !== null && (
        <p role="alert" className={styles['warning']}>
          {problem}
        </p>
      )}
      <Button type="submit" look="ink" size="large" isWide disabled={isBusy}>
        {isBusy ? 'Starting…' : 'Start on this phone'}
      </Button>
    </form>
  );
}
