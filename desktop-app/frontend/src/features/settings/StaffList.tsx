'use client';

import { useState, type ReactElement } from 'react';
import type { Staff } from '@ruby/desktop-backend/bridge';
import { Button, Icon, IconButton } from '@ruby/design';
import { useStaff, useStatus } from '@/shared/counter/CounterProvider';
import { initialsOf } from '@/shared/format/text';
import { Card } from '@/shared/ui/Card';
import styles from './StaffList.module.css';
import { StaffPanel } from './StaffPanel';

const roles = {
  manager: { name: 'Manager', can: 'Everything, and approves deletions and changes to paid orders' },
  cashier: { name: 'Cashier', can: 'Sale, Orders, Stock and Shift' },
} as const;

export function StaffList(): ReactElement {
  const { people } = useStatus();
  const { staffId } = useStaff();
  const [panel, setPanel] = useState<{ readonly member: Staff | null } | null>(null);
  return (
    <Card
      title="Who can use the POS"
      tools={
        <Button look="ink" size="medium" onClick={() => setPanel({ member: null })}>
          <Icon name="plus" size={16} weight={2.4} />
          Add staff
        </Button>
      }
    >
      <ul className={styles['people']}>
        {people.map((member) => (
          <li key={member.staffId} className={styles['person']}>
            <span aria-hidden="true" className={styles['initials']}>
              {initialsOf(member.name)}
            </span>
            <div className={styles['words']}>
              <h3 className={styles['name']}>{member.name}</h3>
              <p className={styles['can']}>{roles[member.role].can}</p>
            </div>
            {member.staffId === staffId && <span className={styles['here']}>Logged in now</span>}
            <span className={styles['role']}>{roles[member.role].name}</span>
            <IconButton label={`Edit ${member.name}`} onClick={() => setPanel({ member })}>
              <Icon name="edit" size={20} />
            </IconButton>
          </li>
        ))}
      </ul>
      {panel && <StaffPanel member={panel.member} onClose={() => setPanel(null)} />}
    </Card>
  );
}
