'use client';

import { useState, type ReactElement } from 'react';
import type { CounterStatus } from '@ruby/desktop-backend/bridge';
import { classNames, Dialog } from '@ruby/design';
import { useStatus } from '@/shared/counter/CounterProvider';
import { dayOf, timeOf } from '@/shared/format/dates';
import { countText } from '@/shared/format/text';
import styles from './ConnectionPill.module.css';

/** Always shows if the cloud can be reached and how many orders wait for it (UI-12). */
export function ConnectionPill(): ReactElement {
  const { sync } = useStatus();
  const [isOpen, setIsOpen] = useState(false);
  const name = { online: 'Online', offline: 'Offline', connecting: 'Connecting' }[sync.connection];
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        title="Internet, sync and printer"
        className={styles['pill']}
        onClick={() => setIsOpen(true)}
      >
        <span aria-hidden="true" className={classNames(styles['dot'], sync.connection === 'online' && styles['on'])} />
        {name}
        {sync.waiting > 0 && <span className={styles['waiting']}>{sync.waiting} waiting</span>}
      </button>
      {isOpen && (
        <Dialog title="Internet and sync" onClose={() => setIsOpen(false)}>
          <div className={styles['inDialog']}>
            <SyncFacts />
          </div>
        </Dialog>
      )}
    </>
  );
}

/** The true state of sync and printing, in words. */
export function SyncFacts(): ReactElement {
  const { sync, waitingToPrint } = useStatus();
  const facts: ReadonlyArray<readonly [string, string]> = [
    ['Internet', connectionText(sync.connection)],
    ['New orders waiting to sync', String(sync.waiting)],
    ['Last synced', sync.lastSuccessAt === null ? 'Not yet' : lastSynced(sync.lastSuccessAt)],
    ['Changes kept only on this PC', String(sync.onlyHere)],
    ['Printer', 'Not connected yet'],
    ['Waiting to print', countText(waitingToPrint, 'paper', 'papers')],
  ];
  const isNew = sync.problem === 'setupCodeNeeded';
  const clockMinutes = Math.round(Math.abs(sync.clockDifferenceSeconds ?? 0) / 60);
  return (
    <div>
      <dl className={styles['list']}>
        {facts.map(([label, value]) => (
          <div key={label} className={styles['fact']}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {sync.needsReview > 0 && (
        <p role="alert" className={styles['alert']}>
          {countText(sync.needsReview, 'order needs', 'orders need')} a check in the cloud. Tell your support person.
        </p>
      )}
      {isNew && (
        <p role="alert" className={styles['alert']}>
          A backup was put back on this PC. A manager must enter a new setup code in Settings, Printer and sync.
        </p>
      )}
      {clockMinutes >= 2 && (
        <p role="alert" className={styles['alert']}>
          The clock of this PC is {clockMinutes} minutes wrong. Correct it in the Windows settings.
        </p>
      )}
      <p className={styles['help']}>
        Every order is saved on this PC first. Later changes, shifts, products and stock stay on this PC until the cloud
        can receive them.
      </p>
    </div>
  );
}

const connectionText = (connection: CounterStatus['sync']['connection']): string =>
  ({ online: 'Online', offline: 'Offline, you can keep selling', connecting: 'Connecting' })[connection];

const lastSynced = (instant: string): string => `${dayOf(instant)}, ${timeOf(instant)}`;
