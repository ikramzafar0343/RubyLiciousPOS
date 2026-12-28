'use client';

import { useState, type ReactElement } from 'react';
import { createUuidV7, formatRupees, toPaisa } from '@ruby/business-rules';
import type { CashMovement } from '@ruby/desktop-backend/bridge';
import { Button, Chip, TextField } from '@ruby/design';
import { useApproval } from '@/shared/approval/ApprovalProvider';
import { ask } from '@/shared/counter/bridge';
import { useSubmit } from '@/shared/counter/useSubmit';
import { useFeedback } from '@/shared/feedback/ToastProvider';
import { timeOf } from '@/shared/format/dates';
import { readRupees, rupeesText } from '@/shared/format/money';
import { Card } from '@/shared/ui/Card';
import { OpenDrawer } from './OpenDrawer';
import styles from './CashMoves.module.css';

interface CashMovesProps {
  readonly movements: readonly CashMovement[];
  readonly onSaved: () => Promise<void>;
}

const newForm = () => ({ movementId: createUuidV7(new Date()), amount: '', reason: '' });

export function CashMoves({ movements, onSaved }: CashMovesProps): ReactElement {
  const withApproval = useApproval();
  const { say } = useFeedback();
  const [direction, setDirection] = useState<'in' | 'out'>('out');
  const [form, setForm] = useState(newForm);
  const amountPaisa = readRupees(form.amount) ?? toPaisa(0);
  const reason = form.reason.trim();
  const words = `${direction === 'in' ? 'Put in' : 'Take out'} ${formatRupees(amountPaisa)}`;

  const { problem, isBusy, submit } = useSubmit(
    () =>
      withApproval(`${words}, ${reason}`, (manager) =>
        ask('moveCash', { movementId: form.movementId, direction, amountPaisa, reason, manager }),
      ),
    () => {
      say(`${direction === 'in' ? 'Put in' : 'Took out'} ${formatRupees(amountPaisa)}, ${reason}`);
      setForm(newForm());
      void onSaved();
    },
  );

  return (
    <Card
      title="Cash in and out"
      subtitle="Suppliers, gas, change and other small payments."
      tools={
        <>
          <form className={styles['form']} onSubmit={submit}>
            <Chip isOn={direction === 'out'} onChoose={() => setDirection('out')}>
              Take out
            </Chip>
            <Chip isOn={direction === 'in'} onChoose={() => setDirection('in')}>
              Put in
            </Chip>
            <div className={styles['amount']}>
              <TextField
                label="Amount in rupees"
                isLabelHidden
                look="amount"
                inputMode="numeric"
                placeholder="Rs"
                value={form.amount}
                onChange={(typed) => setForm({ ...form, amount: rupeesText(typed) })}
              />
            </div>
            <div className={styles['reason']}>
              <TextField
                label="Reason"
                isLabelHidden
                placeholder="Reason"
                maxLength={60}
                value={form.reason}
                onChange={(typed) => setForm({ ...form, reason: typed })}
              />
            </div>
            <Button type="submit" look="ink" size="medium" disabled={isBusy || amountPaisa === 0 || reason === ''}>
              Save
            </Button>
          </form>
          <OpenDrawer />
        </>
      }
    >
      {problem !== null && (
        <p role="alert" className={styles['problem']}>
          {problem}
        </p>
      )}
      <ul className={styles['moves']}>
        {movements.map((move) => (
          <li key={move.movementId} className={styles['move']}>
            <b className={styles['why']}>{move.reason}</b>
            <span className={styles['who']}>
              {timeOf(move.movedAt)}, {move.staffName}
            </span>
            <b className={styles[move.direction]}>
              {move.direction === 'in' ? '+' : '−'} {formatRupees(move.amountPaisa)}
            </b>
          </li>
        ))}
        {movements.length === 0 && <li className={styles['none']}>Nothing taken out or put in yet.</li>}
      </ul>
    </Card>
  );
}
