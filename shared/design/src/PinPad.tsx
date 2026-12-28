import { useEffect, useRef, useState, type ReactElement } from 'react';
import { classNames } from './classNames.ts';
import styles from './PinPad.module.css';

interface PinPadProps {
  readonly length: number;
  /** Called when the last digit is typed. The pad is empty again after it finishes. */
  readonly onPin: (pin: string) => Promise<void>;
  readonly message: string | null;
  readonly isStopped?: boolean;
  readonly isCompact?: boolean;
}

const digits = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

/** Works by touch and by keyboard. The PIN itself is never shown and never kept after it was sent. */
export function PinPad({ length, onPin, message, isStopped = false, isCompact = false }: PinPadProps): ReactElement {
  const [pin, setPin] = useState('');
  const [isChecking, setIsChecking] = useState(false);
  const isOff = isStopped || isChecking;

  const type = (digit: string): void => {
    if (isOff) return;
    const next = pin + digit;
    setPin(next);
    if (next.length < length) return;
    setIsChecking(true);
    void onPin(next).finally(() => {
      setPin('');
      setIsChecking(false);
    });
  };
  const removeLast = (): void => {
    if (!isOff) setPin(pin.slice(0, -1));
  };

  const latest = useRef({ type, removeLast });
  useEffect(() => {
    latest.current = { type, removeLast };
  });
  useEffect(() => {
    const press = (event: KeyboardEvent): void => {
      if (event.target instanceof HTMLInputElement || event.ctrlKey || event.altKey || event.metaKey) return;
      if (/^\d$/.test(event.key)) latest.current.type(event.key);
      else if (event.key === 'Backspace') latest.current.removeLast();
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, []);

  return (
    <div className={classNames(isCompact && styles['compact'])}>
      <div role="img" aria-label={`${pin.length} of ${length} numbers typed`} className={styles['dots']}>
        {Array.from({ length }, (_, index) => (
          <span key={index} className={classNames(styles['dot'], index < pin.length && styles['dotOn'])} />
        ))}
      </div>
      <p role="alert" className={styles['message']}>
        {message}
      </p>
      <div className={styles['keys']}>
        {digits.map((digit) => (
          <Key key={digit} label={digit} isOff={isOff} onPress={() => type(digit)} />
        ))}
        <Key label="C" name="Clear PIN" isOff={isOff} onPress={() => setPin('')} />
        <Key label="0" isOff={isOff} onPress={() => type('0')} />
        <Key label="⌫" name="Delete last number" isOff={isOff} onPress={removeLast} />
      </div>
    </div>
  );
}

interface KeyProps {
  readonly label: string;
  readonly name?: string;
  readonly isOff: boolean;
  readonly onPress: () => void;
}

function Key({ label, name = label, isOff, onPress }: KeyProps): ReactElement {
  return (
    <button type="button" aria-label={name} disabled={isOff} onClick={onPress} className={styles['key']}>
      {label}
    </button>
  );
}
