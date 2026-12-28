'use client';

import { useState, type ReactElement } from 'react';
import { createUuidV7, pinLengths, type StaffRole } from '@ruby/business-rules';
import type { ManagerProof } from '@ruby/contracts';
import { Button, Chip, Drawer, FieldGroup, TextField } from '@ruby/design';
import type { Staff } from '@ruby/mobile-backend/bridge';
import { useApproval } from '@/shared/approval/ApprovalProvider';
import { useFeedback } from '@/shared/feedback/ToastProvider';
import { ask } from '@/shared/phone/bridge';
import { useStaff } from '@/shared/phone/PhoneProvider';
import { isPinComplete, noPin, PinFields } from '@/shared/ui/PinFields';
import styles from './StaffCard.module.css';

interface StaffPanelProps {
  /** Null for a new person. */
  readonly member: Staff | null;
  readonly onClose: () => void;
}

/** Adds, changes or removes one person. A manager types a PIN each time, as on the counter. */
export function StaffPanel({ member, onClose }: StaffPanelProps): ReactElement {
  const me = useStaff();
  const withApproval = useApproval();
  const { say } = useFeedback();
  const [staffId] = useState(() => member?.staffId ?? createUuidV7(new Date()));
  const [name, setName] = useState(member?.name ?? '');
  const [role, setRole] = useState<StaffRole>(member?.role ?? 'cashier');
  const [typed, setTyped] = useState(noPin);
  const [problem, setProblem] = useState<string | null>(null);
  const [isAsking, setIsAsking] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const isPinNeeded = member?.role !== role;
  const isPinRight = typed.pin === '' ? !isPinNeeded : isPinComplete(typed, pinLengths[role]);

  const send = async (isActive: boolean): Promise<void> => {
    if (isBusy) return;
    setIsBusy(true);
    setProblem(null);
    const person = isActive ? name.trim() : (member?.name ?? name);
    const newPin = isActive && typed.pin !== '' ? typed.pin : null;
    const form = { staffId, name: person, role: isActive ? role : (member?.role ?? role), isActive, newPin };
    const what = isActive ? `${member ? 'Change' : 'Add'} staff member ${person}` : `Remove ${person}`;
    const save = (manager: ManagerProof | null) => ask('saveStaff', { form, manager });
    const answer = await withApproval(what, save, true);
    setIsBusy(false);
    setIsAsking(false);
    if (!answer.ok) {
      setProblem(answer.message);
      return;
    }
    say(isActive ? `${person} ${member ? 'updated' : 'added'}` : `${person} removed`);
    onClose();
  };
  const chooseRole = (next: StaffRole): void => {
    setRole(next);
    setTyped(noPin);
  };

  return (
    <Drawer
      title={member ? 'Edit staff' : 'Add staff'}
      onClose={onClose}
      footer={
        <>
          <p role="status" className={styles['problem']}>
            {problem}
          </p>
          {isAsking && member ? (
            <div role="alert">
              <p className={styles['ask']}>Remove {member.name}? Their PIN stops working on this phone.</p>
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
                <Button look="dangerOutline" size="large" disabled={isBusy} onClick={() => setIsAsking(true)}>
                  Remove
                </Button>
              )}
              <Button
                look="ink"
                size="large"
                isWide
                disabled={isBusy || name.trim() === '' || !isPinRight}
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
        <p className={styles['help']}>Cashiers sell and handle orders. Managers also approve deletions and refunds.</p>
      </div>
      <PinFields
        label={isPinNeeded ? 'PIN' : 'New PIN'}
        length={pinLengths[role]}
        typed={typed}
        onChange={setTyped}
        placeholder={isPinNeeded ? '' : 'Empty keeps the present PIN'}
      />
    </Drawer>
  );
}
