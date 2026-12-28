'use client';

import type { ReactElement } from 'react';
import { Button, Chip, FieldGroup } from '@ruby/design';
import { useRead } from '@/shared/counter/useRead';
import styles from './PrinterAndSync.module.css';

interface WindowsPrintersProps {
  readonly chosen: string | null;
  readonly onChoose: (name: string) => void;
}

/** USB and Bluetooth printers are first added in Windows and then chosen here. */
export function WindowsPrinters({ chosen, onChoose }: WindowsPrintersProps): ReactElement {
  const { value, problem, reload } = useRead('listPrinters', null);
  const names = value ?? [];
  const isGone = value !== null && chosen !== null && !names.includes(chosen);
  return (
    <div>
      <FieldGroup label="Printer in Windows">
        {names.map((name) => (
          <Chip key={name} isOn={name === chosen} onChoose={() => onChoose(name)}>
            {name}
          </Chip>
        ))}
        <Button size="medium" onClick={() => void reload()}>
          Look again
        </Button>
      </FieldGroup>
      {value !== null && names.length === 0 && (
        <p className={styles['hint']}>No printer found. Add the printer in the Windows settings first.</p>
      )}
      {isGone && <p className={styles['warning']}>{chosen} is not in Windows any more.</p>}
      {problem !== null && (
        <p role="alert" className={styles['warning']}>
          {problem}
        </p>
      )}
    </div>
  );
}
