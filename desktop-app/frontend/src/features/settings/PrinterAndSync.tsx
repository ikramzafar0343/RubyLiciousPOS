'use client';

import type { ReactElement } from 'react';
import type { PrinterChoices } from '@ruby/desktop-backend/bridge';
import { useStatus } from '@/shared/counter/CounterProvider';
import { Card, Cards } from '@/shared/ui/Card';
import { SyncFacts } from '@/shared/ui/ConnectionPill';
import { BackupCard } from './BackupCard';
import { ConnectCloudCard } from './ConnectCloudCard';
import { NewIdentityCard } from './NewIdentityCard';
import { PrinterCard } from './PrinterCard';
import styles from './PrinterAndSync.module.css';

interface PrinterAndSyncProps {
  readonly saved: PrinterChoices;
  readonly onSaved: () => Promise<void>;
}

export function PrinterAndSync({ saved, onSaved }: PrinterAndSyncProps): ReactElement {
  const { sync } = useStatus();
  return (
    <Cards>
      <PrinterCard saved={saved} onSaved={onSaved} />
      <Card title="Internet and sync" width="half">
        <p className={styles['queue']}>
          <b className={styles['number']}>{sync.waiting}</b> {sync.waiting === 1 ? 'change' : 'changes'} waiting to sync
        </p>
        <SyncFacts />
      </Card>
      {sync.connection === 'none' && <ConnectCloudCard />}
      {sync.problem === 'setupCodeNeeded' && <NewIdentityCard />}
      <BackupCard />
    </Cards>
  );
}
