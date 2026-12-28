'use client';

import { useState, type ReactElement } from 'react';
import type { ActionInput, PaperView } from '@ruby/desktop-backend/bridge';
import { Button } from '@ruby/design';
import { ask } from '@/shared/counter/bridge';
import { useStatus } from '@/shared/counter/CounterProvider';
import { useRead } from '@/shared/counter/useRead';
import { useFeedback } from '@/shared/feedback/ToastProvider';
import { dayOf, timeOf } from '@/shared/format/dates';
import styles from './PapersToCheck.module.css';
import { paperName, problemText } from './printerText';

type Answer = ActionInput<'settlePaper'>['answer'];

/** Papers that may not have come out. Nothing is printed twice unless a person says so (PRN-04). */
export function PapersToCheck(): ReactElement | null {
  const { printer } = useStatus();
  const { warn } = useFeedback();
  const { value, reload } = useRead('readPapersToCheck', null, `${printer.changes} ${printer.toCheck}`);
  const [isBusy, setIsBusy] = useState(false);
  if (!value || value.length === 0) return null;

  const settle = async (paper: PaperView, answer: Answer): Promise<void> => {
    setIsBusy(true);
    const result = await ask('settlePaper', { printJobId: paper.printJobId, answer });
    if (!result.ok) warn(result.message);
    await reload();
    setIsBusy(false);
  };
  return (
    <section aria-label="Papers to check" className={styles['papers']}>
      <h3 className={styles['title']}>Did it print?</h3>
      <ul className={styles['rows']}>
        {value.map((paper) => (
          <li key={paper.printJobId} className={styles['row']}>
            <div className={styles['words']}>
              <b>{paperName(paper)}</b>
              <p className={styles['detail']}>
                {dayOf(paper.createdAt)}, {timeOf(paper.createdAt)}. {problemText(paper.problem ?? '')}.
              </p>
            </div>
            <div className={styles['buttons']}>
              <Button disabled={isBusy} onClick={() => void settle(paper, 'printed')}>
                Yes, it printed
              </Button>
              <Button look="ink" disabled={isBusy} onClick={() => void settle(paper, 'printAgain')}>
                Print again
              </Button>
              <Button look="plain" disabled={isBusy} onClick={() => void settle(paper, 'notNeeded')}>
                Not needed
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
