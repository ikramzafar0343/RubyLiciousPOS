'use client';

import type { ReactElement } from 'react';
import { Button } from '@ruby/design';
import type { PrintView } from '@ruby/mobile-backend/bridge';
import { timeOf } from '@ruby/orders';
import { ask } from '@/shared/phone/bridge';
import styles from './Printing.module.css';

const names = { receipt: 'Receipt', kitchen_ticket: 'Kitchen ticket', test_page: 'Test page' } as const;
/** The exact words of UI-14. "Printed" is said only when a person has confirmed it. */
const states = {
  sending: 'Printing…',
  sent: 'Sent to printer',
  confirmed: 'Printed',
  failed: 'Not printed',
  unknown: 'Check printer',
} as const;

export function PaperList({ papers }: { readonly papers: readonly PrintView[] }): ReactElement | null {
  if (papers.length === 0) return null;
  return (
    <ul role="status" className={styles['papers']}>
      {papers.map((paper) => (
        <Paper key={paper.printJobId} paper={paper} />
      ))}
    </ul>
  );
}

function Paper({ paper }: { readonly paper: PrintView }): ReactElement {
  const { printJobId, document, copyNumber, orderNumber, state, createdAt } = paper;
  const name = [names[document], orderNumber, copyNumber > 1 ? `copy ${copyNumber}` : null].filter(Boolean).join(', ');
  const settle = (answer: 'confirmed' | 'failed'): void => void ask('finishPrint', { printJobId, state: answer });
  return (
    <li>
      {name}, {timeOf(createdAt)}: <b>{states[state]}</b>
      {state === 'unknown' && (
        <div className={styles['question']}>
          <p>The connection was lost while printing. Did this paper come out?</p>
          <div className={styles['buttons']}>
            <Button isWide onClick={() => settle('failed')}>
              No, it did not
            </Button>
            <Button isWide onClick={() => settle('confirmed')}>
              Yes, it did
            </Button>
          </div>
        </div>
      )}
    </li>
  );
}
