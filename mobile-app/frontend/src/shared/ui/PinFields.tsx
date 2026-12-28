'use client';

import type { ReactElement } from 'react';
import { TextField } from '@ruby/design';
import { digitsOnly } from '@ruby/orders';

export interface TypedPin {
  readonly pin: string;
  readonly again: string;
}
export const noPin: TypedPin = { pin: '', again: '' };
export const isPinComplete = ({ pin, again }: TypedPin, length: number): boolean =>
  pin.length === length && again === pin;

interface PinFieldsProps {
  readonly label: string;
  readonly length: number;
  readonly typed: TypedPin;
  readonly onChange: (typed: TypedPin) => void;
  readonly placeholder?: string;
}

/** A new PIN, typed twice. */
export function PinFields({ label, length, typed, onChange, placeholder = '' }: PinFieldsProps): ReactElement {
  const { pin, again } = typed;
  const isDifferent = again.length === length && again !== pin;
  return (
    <>
      <TextField
        label={`${label}, ${length} numbers`}
        type="password"
        inputMode="numeric"
        placeholder={placeholder}
        value={pin}
        onChange={(text) => onChange({ pin: digitsOnly(text, length), again })}
      />
      <TextField
        label="The same PIN again"
        type="password"
        inputMode="numeric"
        value={again}
        onChange={(text) => onChange({ pin, again: digitsOnly(text, length) })}
        problem={isDifferent ? 'The two PINs are different.' : null}
      />
    </>
  );
}
