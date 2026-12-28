import type { ReactElement } from 'react';
import { classNames } from './classNames.ts';
import { Icon } from './Icon.tsx';
import styles from './Stepper.module.css';

interface StepperProps {
  /** The number between the two buttons. */
  readonly value: string;
  readonly lessLabel: string;
  readonly moreLabel: string;
  readonly onLess: () => void;
  readonly onMore: () => void;
  readonly look?: 'outline' | 'onDark';
  readonly isOff?: boolean;
}

export function Stepper(props: StepperProps): ReactElement {
  const { value, lessLabel, moreLabel, onLess, onMore, look = 'outline', isOff = false } = props;
  return (
    <div className={classNames(styles['stepper'], styles[look])}>
      <button type="button" aria-label={lessLabel} disabled={isOff} onClick={onLess} className={styles['step']}>
        <Icon name="minus" size={16} weight={2.4} />
      </button>
      <span className={styles['value']}>{value}</span>
      <button type="button" aria-label={moreLabel} disabled={isOff} onClick={onMore} className={styles['step']}>
        <Icon name="plus" size={16} weight={2.4} />
      </button>
    </div>
  );
}
