'use client';

import { useState, type ReactElement } from 'react';
import { Button, Icon, IconButton } from '@ruby/design';
import type { Staff } from '@ruby/mobile-backend/bridge';
import { useStaff, useStatus } from '@/shared/phone/PhoneProvider';
import { Card } from '@/shared/ui/Card';
import styles from './StaffCard.module.css';
import { StaffPanel } from './StaffPanel';

/** A phone that works alone keeps its own staff list. With a cloud the counter app changes it. */
export function StaffCard(): ReactElement | null {
  const { people, sync } = useStatus();
  const me = useStaff();
  const [panel, setPanel] = useState<{ readonly member: Staff | null } | null>(null);
  if (sync.connection !== 'none' || me.role !== 'manager') return null;
  return (
    <Card title="Who can use this phone">
      <ul className={styles['people']}>
        {people.map((member) => (
          <li key={member.staffId} className={styles['person']}>
            <div className={styles['words']}>
              <p className={styles['name']}>{member.name}</p>
              <p className={styles['role']}>{member.role === 'manager' ? 'Manager' : 'Cashier'}</p>
            </div>
            <IconButton label={`Edit ${member.name}`} onClick={() => setPanel({ member })}>
              <Icon name="edit" size={20} />
            </IconButton>
          </li>
        ))}
      </ul>
      <Button look="ink" onClick={() => setPanel({ member: null })}>
        Add staff
      </Button>
      {panel && <StaffPanel member={panel.member} onClose={() => setPanel(null)} />}
    </Card>
  );
}
