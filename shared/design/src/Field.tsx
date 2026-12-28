import type { ComponentProps, ReactElement, ReactNode } from 'react';
import { classNames } from './classNames.ts';
import styles from './Field.module.css';

interface TextFieldProps extends Omit<ComponentProps<'input'>, 'className' | 'onChange' | 'value'> {
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  /** Read aloud but not shown, when the placeholder already says it. */
  readonly isLabelHidden?: boolean;
  readonly look?: 'normal' | 'pill' | 'big' | 'amount';
  /** Shown under the field and read aloud. */
  readonly problem?: string | null;
}

export function TextField(props: TextFieldProps): ReactElement {
  const { label, onChange, isLabelHidden = false, look = 'normal', problem = null, ...rest } = props;
  return (
    <label className={classNames(styles['label'], styles[`label-${look}`])}>
      <span className={isLabelHidden ? styles['hidden'] : undefined}>{label}</span>
      <input
        autoComplete="off"
        {...rest}
        aria-invalid={problem !== null}
        onChange={(event) => onChange(event.target.value)}
        className={classNames(styles['input'], styles[look], problem !== null && styles['wrong'])}
      />
      {problem !== null && (
        <span role="alert" className={styles['problem']}>
          {problem}
        </span>
      )}
    </label>
  );
}

interface SwitchProps {
  readonly isOn: boolean;
  readonly onFlip: () => void;
  readonly label: string;
  /** What is shown next to the switch. */
  readonly children?: ReactNode;
  readonly isRow?: boolean;
  readonly isDisabled?: boolean;
}

export function Switch({ isOn, onFlip, label, children, isRow = false, isDisabled }: SwitchProps): ReactElement {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={isOn}
      aria-label={label}
      disabled={isDisabled}
      onClick={onFlip}
      className={classNames(styles['switch'], isRow && styles['switchRow'])}
    >
      <span aria-hidden="true" className={classNames(styles['track'], isOn && styles['trackOn'])}>
        <span className={styles['knob']} />
      </span>
      {children}
    </button>
  );
}

/** A small heading above a group of choices. */
export function FieldGroup({
  label,
  children,
}: {
  readonly label: string;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <div role="group" aria-label={label}>
      <p className={styles['groupLabel']}>{label}</p>
      <div className={styles['choices']}>{children}</div>
    </div>
  );
}
