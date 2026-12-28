import type { ComponentProps, ReactElement } from 'react';
import { classNames } from './classNames.ts';
import styles from './Button.module.css';

interface ButtonProps extends Omit<ComponentProps<'button'>, 'className'> {
  /** `ink` is the main button on a light screen, `gold` on a dark one. */
  readonly look?: 'ink' | 'gold' | 'outline' | 'danger' | 'dangerOutline' | 'plain';
  readonly size?: 'small' | 'medium' | 'large';
  readonly isWide?: boolean;
}

export function Button({ look = 'outline', size = 'small', isWide = false, ...rest }: ButtonProps): ReactElement {
  return (
    <button
      type="button"
      {...rest}
      className={classNames(styles['button'], styles[look], styles[size], isWide && styles['wide'])}
    />
  );
}

interface IconButtonProps extends Omit<ComponentProps<'button'>, 'className' | 'aria-label'> {
  /** What the button does, in words, because it shows only a picture. */
  readonly label: string;
  readonly isDanger?: boolean;
}

export function IconButton({ label, isDanger = false, ...rest }: IconButtonProps): ReactElement {
  return (
    <button
      type="button"
      {...rest}
      aria-label={label}
      title={label}
      className={classNames(styles['round'], isDanger && styles['roundDanger'])}
    />
  );
}

interface ChipProps {
  readonly isOn: boolean;
  readonly onChoose: () => void;
  readonly children: string;
  readonly isFilled?: boolean;
}

/** One choice of a small group. The chosen one is dark. */
export function Chip({ isOn, onChoose, children, isFilled = false }: ChipProps): ReactElement {
  return (
    <button
      type="button"
      aria-pressed={isOn}
      onClick={onChoose}
      className={classNames(styles['chip'], isFilled && styles['chipFilled'], isOn && styles['chipOn'])}
    >
      {children}
    </button>
  );
}
