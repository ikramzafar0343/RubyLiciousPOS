'use client';

import type { ReactElement } from 'react';
import type { PrinterChoices } from '@ruby/desktop-backend/bridge';
import { Chip, FieldGroup, Switch } from '@ruby/design';
import { ask } from '@/shared/counter/bridge';
import { useStatus } from '@/shared/counter/CounterProvider';
import { useFeedback } from '@/shared/feedback/ToastProvider';
import { Card, Cards } from '@/shared/ui/Card';
import { SyncFacts } from '@/shared/ui/ConnectionPill';
import { BackupCard } from './BackupCard';
import { NewIdentityCard } from './NewIdentityCard';
import styles from './PrinterAndSync.module.css';

const connections = [
  ['usb', 'USB'],
  ['network', 'Network (LAN)'],
  ['bluetooth', 'Bluetooth'],
] as const;

interface PrinterAndSyncProps {
  readonly saved: PrinterChoices;
  readonly onSaved: () => Promise<void>;
}

export function PrinterAndSync({ saved, onSaved }: PrinterAndSyncProps): ReactElement {
  const { sync } = useStatus();
  const { warn } = useFeedback();
  const save = async (part: Partial<PrinterChoices>): Promise<void> => {
    const answer = await ask('savePrinterChoices', { ...saved, ...part });
    if (!answer.ok) warn(answer.message);
    await onSaved();
  };
  return (
    <Cards>
      <Card title="80 mm printer" width="wide">
        <p className={styles['state']}>Not connected yet</p>
        <FieldGroup label="How it connects">
          {connections.map(([connection, label]) => (
            <Chip key={connection} isOn={saved.connection === connection} onChoose={() => void save({ connection })}>
              {label}
            </Chip>
          ))}
        </FieldGroup>
        <div className={styles['switches']}>
          <Switch
            isRow
            isOn={saved.printsReceipt}
            label="Print the customer receipt after payment"
            onFlip={() => void save({ printsReceipt: !saved.printsReceipt })}
          >
            Print the customer receipt after payment
          </Switch>
          <Switch
            isRow
            isOn={saved.printsKitchenTicket}
            label="Print the kitchen ticket when an order is sent"
            onFlip={() => void save({ printsKitchenTicket: !saved.printsKitchenTicket })}
          >
            Print the kitchen ticket when an order is sent
          </Switch>
        </div>
      </Card>
      <Card title="Internet and sync" width="half">
        <p className={styles['queue']}>
          <b className={styles['number']}>{sync.waiting}</b> {sync.waiting === 1 ? 'change' : 'changes'} waiting to sync
        </p>
        <SyncFacts />
      </Card>
      {sync.problem === 'setupCodeNeeded' && <NewIdentityCard />}
      <BackupCard />
    </Cards>
  );
}
