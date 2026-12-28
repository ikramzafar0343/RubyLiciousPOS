'use client';

import type { ReactElement } from 'react';
import { Button, Icon, IconButton } from '@ruby/design';
import { initialsOf } from '@ruby/orders';
import { goBack, goTo, type Place } from '@/shared/navigation/useView';
import { useStatus } from '@/shared/phone/PhoneProvider';
import { Card } from '@/shared/ui/Card';
import { Header } from '@/shared/ui/Header';
import module from '@/shared/ui/Module.module.css';
import styles from './Staff.module.css';
import { StaffPanel } from './StaffPanel';

const close = (): void => goBack('staff');

/** A phone that works alone keeps its own staff list. With a cloud the counter app changes it. */
export default function StaffScreen({ place }: { readonly place: Place }): ReactElement {
  const { people, sync } = useStatus();
  const isOwnList = sync.connection === 'none';
  const chosen = place.panel === 'edit' ? people.find(({ staffId }) => staffId === place.recordId) : undefined;
  return (
    <>
      <Header title="Staff" />
      <main className={module['cards']}>
        <Card title="Who can use this phone">
          <ul className={styles['people']}>
            {people.map(({ staffId, name, role, hasPin }) => (
              <li key={staffId} className={styles['person']}>
                <span aria-hidden="true" className={styles['initials']}>
                  {initialsOf(name)}
                </span>
                <div className={styles['words']}>
                  <p className={styles['name']}>{name}</p>
                  <p className={styles['role']}>
                    {role === 'manager' ? 'Manager' : 'Cashier'}
                    {!hasPin && ', PIN does not work on phones yet'}
                  </p>
                </div>
                {isOwnList && (
                  <IconButton label={`Edit ${name}`} onClick={() => goTo('staff', 'edit', staffId)}>
                    <Icon name="edit" size={20} />
                  </IconButton>
                )}
              </li>
            ))}
          </ul>
          {isOwnList ? (
            <Button look="ink" size="medium" isWide onClick={() => goTo('staff', 'add')}>
              <Icon name="plus" size={16} weight={2.4} />
              Add staff
            </Button>
          ) : (
            <p className={styles['role']}>
              Every device of the restaurant shares this list. A manager changes it in the counter app, in Settings.
            </p>
          )}
        </Card>
      </main>
      {isOwnList && (place.panel === 'add' || chosen) && (
        <StaffPanel key={chosen?.staffId ?? 'new'} member={chosen ?? null} onClose={close} />
      )}
    </>
  );
}
