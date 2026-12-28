'use client';

import type { ReactElement } from 'react';
import { Button } from '@ruby/design';
import type { PhoneStatus } from '@ruby/mobile-backend/bridge';
import { countText, dayOf, timeOf } from '@ruby/orders';
import { ask } from '@/shared/phone/bridge';
import { useStatus } from '@/shared/phone/PhoneProvider';
import { Card } from '@/shared/ui/Card';
import { StorageNotes } from './StorageNotes';
import styles from './ThisPhone.module.css';

const connections: Readonly<Record<PhoneStatus['sync']['connection'], string>> = {
  none: 'No server yet',
  online: 'Online',
  offline: 'Offline, you can keep selling',
  connecting: 'Connecting',
};

const problems: Readonly<Record<string, string>> = {
  deviceBlocked: 'A manager blocked this phone. Its orders stay here. Ask a manager.',
  loginNeeded: 'The cloud does not know this phone any more. Its orders stay here. Ask a manager.',
  localFault: 'New data could not be saved on this phone. It may be full.',
};

/** The true state of the internet and of sync, in words (UI-12). */
export function SyncCard(): ReactElement {
  const { sync } = useStatus();
  const { lastSuccessAt } = sync;
  if (sync.connection === 'none') return <AloneCard />;
  const facts: ReadonlyArray<readonly [string, string]> = [
    ['Connection', connections[sync.connection]],
    ['Changes waiting to sync', String(sync.waiting)],
    ['Last synced', lastSuccessAt === null ? 'Not yet' : `${dayOf(lastSuccessAt)}, ${timeOf(lastSuccessAt)}`],
  ];
  const problem = sync.problem === null ? undefined : problems[sync.problem];
  const clockMinutes = Math.round(Math.abs(sync.clockDifferenceSeconds ?? 0) / 60);
  return (
    <Card title="Internet and sync">
      <dl>
        {facts.map(([label, value]) => (
          <div key={label} className={styles['fact']}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {problem !== undefined && (
        <p role="alert" className={styles['alert']}>
          {problem}
        </p>
      )}
      {clockMinutes >= 2 && (
        <p role="alert" className={styles['alert']}>
          The clock of this phone is {countText(clockMinutes, 'minute', 'minutes')} wrong. Correct it in the Android
          settings.
        </p>
      )}
      <StorageNotes />
      <p className={styles['help']}>
        Every order is saved on this phone first. It syncs only while this app is open. Removing the app or clearing the
        data of Chrome deletes orders that are not synced yet. Locking the phone never does.
      </p>
      <div className={styles['buttons']}>
        <Button onClick={() => void ask('wake', null)}>Sync now</Button>
      </div>
    </Card>
  );
}

/** A phone without a cloud has nothing to sync with, and its data is nowhere else. */
const AloneCard = (): ReactElement => (
  <Card title="Saved on this phone">
    <p>This phone works alone. It does not see the orders of the counter, and the counter does not see these.</p>
    <StorageNotes />
    <p className={styles['help']}>
      There is no copy anywhere else yet. Removing the app, clearing its data or losing the phone loses all its orders.
      Locking the phone never does.
    </p>
  </Card>
);
