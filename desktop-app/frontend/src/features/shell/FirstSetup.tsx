'use client';

import { useState, type ReactElement } from 'react';
import { Button } from '@ruby/design';
import { ask } from '@/shared/counter/bridge';
import { useSubmit } from '@/shared/counter/useSubmit';
import { RestoreForm } from './RestoreForm';
import { SetupForm } from './SetupForm';
import styles from './Forms.module.css';

/** A new PC starts alone, joins a cloud, or takes over from an old one with a backup. */
export function FirstSetup(): ReactElement {
  const [way, setWay] = useState<'choose' | 'cloud' | 'backup'>('choose');
  const { problem, isBusy, submit } = useSubmit(() => ask('startWithoutCloud', null));
  const goBack = (): void => setWay('choose');
  if (way === 'backup') return <RestoreForm onBack={goBack} />;
  if (way === 'cloud') return <SetupForm onBack={goBack} />;
  return (
    <form className={styles['form']} onSubmit={submit}>
      <div>
        <h2 className={styles['title']}>Set up this PC</h2>
        <p className={styles['help']}>
          You can start now without internet. Everything is saved on this PC. A manager can connect a cloud later in
          Settings.
        </p>
      </div>
      {problem !== null && (
        <p role="alert" className={styles['problem']}>
          {problem}
        </p>
      )}
      <Button type="submit" look="ink" size="large" isWide disabled={isBusy}>
        Start on this PC
      </Button>
      <Button look="outline" size="large" isWide disabled={isBusy} onClick={() => setWay('cloud')}>
        I have a cloud address and a code
      </Button>
      <Button look="plain" disabled={isBusy} onClick={() => setWay('backup')}>
        I have a backup of the old PC
      </Button>
    </form>
  );
}
