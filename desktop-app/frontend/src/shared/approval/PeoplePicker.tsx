import type { ReactElement } from 'react';
import type { Staff } from '@ruby/desktop-backend/bridge';
import { classNames } from '@ruby/design';
import { initialsOf } from '@/shared/format/text';
import styles from './PeoplePicker.module.css';

interface PeoplePickerProps {
  readonly people: readonly Staff[];
  readonly chosenId: string;
  readonly onChoose: (staffId: string) => void;
}

export function PeoplePicker({ people, chosenId, onChoose }: PeoplePickerProps): ReactElement {
  return (
    <div role="group" aria-label="Choose your name" className={styles['people']}>
      {people.map(({ staffId, name }) => (
        <button
          key={staffId}
          type="button"
          aria-pressed={staffId === chosenId}
          onClick={() => onChoose(staffId)}
          className={classNames(styles['person'], staffId === chosenId && styles['chosen'])}
        >
          <span aria-hidden="true" className={styles['initials']}>
            {initialsOf(name)}
          </span>
          <span className={styles['name']}>{name}</span>
        </button>
      ))}
    </div>
  );
}
