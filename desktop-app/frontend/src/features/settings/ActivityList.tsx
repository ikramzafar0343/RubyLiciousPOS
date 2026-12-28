'use client';

import { useCallback, useEffect, useState, type ReactElement } from 'react';
import type { ActivityRow } from '@ruby/desktop-backend/bridge';
import { Button } from '@ruby/design';
import { ask } from '@/shared/counter/bridge';
import { dayOf, timeOf } from '@/shared/format/dates';
import { Card } from '@/shared/ui/Card';
import { LoadingMessage, ProblemMessage } from '@/shared/ui/Message';
import styles from './ActivityList.module.css';

const pageSize = 20;
const words: Readonly<Record<string, string>> = {
  orderCreated: 'New order',
  orderEdited: 'Changed order',
  orderPaid: 'Took cash',
  orderCancelled: 'Cancelled order',
  orderDeleted: 'Deleted order',
  orderReviewed: 'Checked order',
  reviewSettled: 'Settled a change made on two counters,',
  'order.kitchen': 'Sent to the kitchen',
  'order.ready': 'Marked ready',
  'order.completed': 'Handed over',
  approved: 'Approved',
  cashPutIn: 'Put in',
  cashTakenOut: 'Took out',
  shiftStarted: 'Started the shift with',
  shiftClosed: 'Closed the shift',
  productAdded: 'Added product',
  productEdited: 'Changed product',
  productRemoved: 'Removed product',
  stockAdded: 'Added stock item',
  stockEdited: 'Changed stock item',
  stockMoved: 'Changed stock',
  stockRemoved: 'Removed stock item',
  receiptChanged: 'Changed the receipt',
  printerChanged: 'Changed the printer settings',
  paperPrinted: 'Printed',
  paperReprinted: 'Printed again',
  drawerOpened: 'Opened the drawer',
  staffChanged: 'Changed staff',
  staffSignedIn: 'Logged in',
  staffSignedOut: 'Logged out',
  screenLocked: 'Locked, nobody used the counter',
  pinWrong: 'Typed a wrong PIN',
  pinLocked: 'Too many wrong PINs, had to wait',
  pinInUse: 'Tried a PIN that is already used',
  setupCodeMade: 'Made a setup code',
  backupRestored: 'Put back a backup, counter',
  backupFolderChanged: 'Changed the backups,',
};

export function ActivityList(): ReactElement {
  const [rows, setRows] = useState<readonly ActivityRow[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);

  const read = useCallback((known: readonly ActivityRow[]) => {
    const last = known.at(-1);
    const after = last ? { activityId: last.activityId, happenedAt: last.happenedAt } : null;
    return ask('readActivity', { after }).then((answer) => {
      setProblem(answer.ok ? null : answer.message);
      if (!answer.ok) return;
      setRows([...known, ...answer.value]);
      setHasMore(answer.value.length === pageSize);
    });
  }, []);

  useEffect(() => {
    void read([]);
  }, [read]);

  return (
    <Card title="Who did what" subtitle="Nobody can edit or delete this record.">
      {problem !== null && <ProblemMessage text={problem} onRetry={() => void read(rows ?? [])} />}
      {!rows && problem === null && <LoadingMessage />}
      <ul className={styles['rows']}>
        {rows?.map((row) => (
          <li key={row.activityId} className={styles['row']}>
            <span className={styles['when']}>
              {dayOf(row.happenedAt)}, {timeOf(row.happenedAt)}
            </span>
            <b className={styles['who']}>{row.staffName}</b>
            <span className={styles['what']}>
              {words[row.action] ?? row.action}
              {row.detail === null ? '' : `: ${row.detail}`}
            </span>
          </li>
        ))}
      </ul>
      {hasMore && (
        <div className={styles['more']}>
          <Button size="medium" onClick={() => void read(rows ?? [])}>
            Show more
          </Button>
        </div>
      )}
    </Card>
  );
}
