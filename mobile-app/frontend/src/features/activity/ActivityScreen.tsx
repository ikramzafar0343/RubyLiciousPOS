'use client';

import { useCallback, useEffect, useState, type ReactElement } from 'react';
import { activityPageSize, type ActivityRow } from '@ruby/mobile-backend/bridge';
import { Button } from '@ruby/design';
import { activityText, dayOf, timeOf } from '@ruby/orders';
import { ask } from '@/shared/phone/bridge';
import { Card } from '@/shared/ui/Card';
import { Header } from '@/shared/ui/Header';
import { EmptyMessage, LoadingMessage, ProblemMessage } from '@/shared/ui/Message';
import module from '@/shared/ui/Module.module.css';
import styles from './ActivityScreen.module.css';

/** What everybody did on this phone, the newest first. */
export default function ActivityScreen(): ReactElement {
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
      setHasMore(answer.value.length === activityPageSize);
    });
  }, []);

  useEffect(() => {
    void read([]);
  }, [read]);

  return (
    <>
      <Header title="Activity" />
      <main tabIndex={0} aria-label="Activity" className={module['cards']}>
        <Card title="Who did what">
          <p className={styles['help']}>Nobody can edit or delete this record. It shows what was done on this phone.</p>
          {problem !== null && <ProblemMessage text={problem} onRetry={() => void read(rows ?? [])} />}
          {!rows && problem === null && <LoadingMessage />}
          {rows?.length === 0 && <EmptyMessage>Nothing was done yet.</EmptyMessage>}
          <ul className={styles['rows']}>
            {rows?.map((row) => (
              <li key={row.activityId} className={styles['row']}>
                <p className={styles['what']}>{activityText(row)}</p>
                <p className={styles['who']}>
                  {row.staffName}, {dayOf(row.happenedAt)} at {timeOf(row.happenedAt)}
                </p>
              </li>
            ))}
          </ul>
          {hasMore && (
            <Button size="medium" isWide onClick={() => void read(rows ?? [])}>
              Show more
            </Button>
          )}
        </Card>
      </main>
    </>
  );
}
