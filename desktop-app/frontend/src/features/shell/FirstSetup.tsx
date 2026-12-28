'use client';

import { useState, type ReactElement } from 'react';
import { Button } from '@ruby/design';
import { RestoreForm } from './RestoreForm';
import { SetupForm } from './SetupForm';
import styles from './Forms.module.css';

/** A new PC starts empty, or takes over from an old one with a backup. */
export function FirstSetup(): ReactElement {
  const [hasBackup, setHasBackup] = useState(false);
  if (hasBackup) return <RestoreForm onBack={() => setHasBackup(false)} />;
  return (
    <div className={styles['form']}>
      <SetupForm />
      <Button look="plain" onClick={() => setHasBackup(true)}>
        I have a backup of the old PC
      </Button>
    </div>
  );
}
