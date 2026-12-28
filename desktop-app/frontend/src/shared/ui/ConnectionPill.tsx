'use client';

import { useState, type ReactElement } from 'react';
import type { CounterStatus } from '@ruby/desktop-backend/bridge';
import { classNames, Dialog } from '@ruby/design';
import { useStatus } from '@/shared/counter/CounterProvider';
import { dayOf, timeOf } from '@/shared/format/dates';
import { countText } from '@/shared/format/text';
import { PapersToCheck } from '@/shared/printing/PapersToCheck';
import { mustCheckPrinter, printerState } from '@/shared/printing/printerText';
import styles from './ConnectionPill.module.css';

/** Always shows if the cloud can be reached and how much waits for it (UI-12). */
export function ConnectionPill(): ReactElement {
  const { sync, printer } = useStatus();
  const [isOpen, setIsOpen] = useState(false);
  const name = { online: 'Online', offline: 'Offline', connecting: 'Connecting', none: 'On this PC' }[sync.connection];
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
        {sync.waiting > 0 && sync.connection !== 'none' && (
          <span className={styles['waiting']}>{sync.waiting} waiting</span>
        )}
        {mustCheckPrinter(printer) && <span className={styles['check']}>Check printer</span>}
      </button>
      {isOpen && (
        <Dialog title="Internet, sync and printer" onClose={() => setIsOpen(false)}>
          <div className={styles['inDialog']}>
            <SyncFacts />
            <PapersToCheck />
          </div>
        </Dialog>
      )}
    </>
  );
}

/** The true state of sync and printing, in words. */
export function SyncFacts(): ReactElement {
  const { sync, printer } = useStatus();
  const facts: ReadonlyArray<readonly [string, string]> = [
    ['Internet', connectionText(sync.connection)],
    ['Changes waiting to sync', String(sync.waiting)],
    ['Last synced', sync.lastSuccessAt === null ? 'Not yet' : lastSynced(sync.lastSuccessAt)],
    ['Printer', printerState(printer)],
    ['Waiting to print', countText(printer.waiting, 'paper', 'papers')],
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
          {countText(sync.needsReview, 'thing needs', 'things need')} a check. A manager can open Settings, Needs
          review.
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
        {sync.connection === 'none'
          ? 'Everything is saved only on this PC. Make a second copy of the backups in Settings, Printer and sync. A manager can connect a cloud there later.'
          : 'Everything is saved on this PC first. Orders, shifts, products and stock are then sent to the cloud and to the other counters.'}
      </p>
    </div>
  );
}

const connectionText = (connection: CounterStatus['sync']['connection']): string =>
  ({
    online: 'Online',
    offline: 'Offline, you can keep selling',
    connecting: 'Connecting',
    none: 'Not needed, no cloud yet',
  })[connection];

const lastSynced = (instant: string): string => `${dayOf(instant)}, ${timeOf(instant)}`;
