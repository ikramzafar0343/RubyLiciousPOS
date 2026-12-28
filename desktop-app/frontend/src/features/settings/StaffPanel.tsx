'use client';

import { useState, type ReactElement } from 'react';
import { createUuidV7, pinLengths, type StaffRole } from '@ruby/business-rules';
import type { ManagerProof } from '@ruby/contracts';
import type { ActionAnswer, ActionResults, Staff } from '@ruby/desktop-backend/bridge';
import { Button, Chip, Drawer, FieldGroup, TextField } from '@ruby/design';
import { useApproval } from '@/shared/approval/ApprovalProvider';
import { ask } from '@/shared/counter/bridge';
import { cloudProblemText } from '@/shared/counter/cloudProblem';
import { useStaff, useStatus } from '@/shared/counter/CounterProvider';
import { useFeedback } from '@/shared/feedback/ToastProvider';
import { digitsOnly } from '@/shared/format/text';
import styles from './StaffPanel.module.css';

interface StaffPanelProps {
  /** Null for a new person. */
  readonly member: Staff | null;
  readonly onClose: () => void;
}

/** With a cloud, staff are shared by every counter and the cloud saves them. A manager types a PIN each time. */
export function StaffPanel({ member, onClose }: StaffPanelProps): ReactElement {
  const me = useStaff();
  const { sync } = useStatus();
  const withApproval = useApproval();
  const { say } = useFeedback();
  const [staffId] = useState(() => member?.staffId ?? createUuidV7(new Date()));
  const [name, setName] = useState(member?.name ?? '');
  const [role, setRole] = useState<StaffRole>(member?.role ?? 'cashier');
  const [pin, setPin] = useState('');
  const [again, setAgain] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [isAsking, setIsAsking] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const length = pinLengths[role];
  const isPinNeeded = member?.role !== role;
  const isPinRight = pin === '' ? !isPinNeeded : pin.length === length && again === pin;
  const canSave = sync.connection === 'online' || sync.connection === 'none';

  const send = async (isActive: boolean): Promise<void> => {
    if (isBusy) return;
    setIsBusy(true);
    setProblem(null);
    const person = isActive ? name.trim() : (member?.name ?? name);
    const form = isActive
      ? { staffId, name: person, role, isActive, newPin: pin === '' ? null : pin }
      : { staffId, name: person, role: member?.role ?? role, isActive, newPin: null };
    const what = isActive ? `${member ? 'Change' : 'Add'} staff member ${person}` : `Remove ${person}`;
    const answer = await withApproval(what, (manager) => saveStaff(form, manager), true);
    setIsBusy(false);
    setIsAsking(false);
    if (!answer.ok) {
      setProblem(answer.message);
      return;
    }
    const { value } = answer;
    if (value.kind !== 'saved') {
      setProblem(cloudProblemText({ ...value, kind: value.kind }));
      return;
    }
    say(isActive ? `${person} ${member ? 'updated' : 'added'}` : `${person} removed`);
    onClose();
  };

  return (
    <Drawer
      title={member ? 'Edit staff' : 'Add staff'}
      onClose={onClose}
      footer={
        <>
          <p role="status" className={styles['problem']}>
            {problem ?? (canSave ? '' : 'Staff can be changed only with internet.')}
          </p>
          {isAsking && member ? (
            <div role="alert">
              <p className={styles['ask']}>Remove {member.name}? Their PIN stops working on every counter.</p>
              <div className={styles['buttons']}>
                <Button size="large" isWide onClick={() => setIsAsking(false)}>
                  Keep them
                </Button>
                <Button look="danger" size="large" isWide disabled={isBusy} onClick={() => void send(false)}>
                  Yes, remove
                </Button>
              </div>
            </div>
          ) : (
            <div className={styles['buttons']}>
              {member && member.staffId !== me.staffId && (
                <Button
                  look="dangerOutline"
                  size="large"
                  disabled={!canSave || isBusy}
                  onClick={() => setIsAsking(true)}
                >
                  Remove
                </Button>
              )}
              <Button
                look="ink"
                size="large"
                isWide
                disabled={!canSave || isBusy || name.trim() === '' || !isPinRight}
                onClick={() => void send(true)}
              >
                Save staff
              </Button>
            </div>
          )}
        </>
      }
    >
      <TextField label="Name" placeholder="Full name" maxLength={60} value={name} onChange={setName} />
      <div>
        <FieldGroup label="Role">
          <Chip isOn={role === 'cashier'} onChoose={() => chooseRole('cashier')}>
            Cashier
          </Chip>
          <Chip isOn={role === 'manager'} onChoose={() => chooseRole('manager')}>
            Manager
          </Chip>
        </FieldGroup>
        <p className={styles['help']}>
          Cashiers use Sale, Orders, Stock and Shift. Managers use everything and approve deletions.
        </p>
      </div>
      <TextField
        label={`${isPinNeeded ? 'PIN' : 'New PIN'}, ${length} numbers`}
        type="password"
        inputMode="numeric"
        placeholder={isPinNeeded ? '' : 'Leave empty to keep the present PIN'}
        value={pin}
        onChange={(typed) => setPin(digitsOnly(typed, length))}
      />
      {pin !== '' && (
        <TextField
          label="The same PIN again"
          type="password"
          inputMode="numeric"
          value={again}
          onChange={(typed) => setAgain(digitsOnly(typed, length))}
          problem={again.length === length && again !== pin ? 'The two PINs are different.' : null}
        />
      )}
    </Drawer>
  );

  function chooseRole(next: StaffRole): void {
    setRole(next);
    setPin('');
    setAgain('');
  }
}

type StaffForm = Omit<Parameters<typeof ask<'saveStaff'>>[1], 'manager'>;

/** A wrong PIN comes back from the cloud. It is turned into the answer that lets the manager type it again. */
async function saveStaff(
  form: StaffForm,
  manager: ManagerProof | null,
): Promise<ActionAnswer<ActionResults['saveStaff']>> {
  if (!manager) return { ok: false, code: 'managerNeeded', message: 'A manager must approve this', waitSeconds: 0 };
  const answer = await ask('saveStaff', { ...form, manager });
  if (!answer.ok || answer.value.kind === 'saved') return answer;
  const { code, retryAfterSeconds } = answer.value;
  if (code !== 'pinWrong' && code !== 'pinLocked') return answer;
  return {
    ok: false,
    code: 'pinWrong',
    message: cloudProblemText({ ...answer.value, kind: 'refused' }),
    waitSeconds: retryAfterSeconds,
  };
}
