'use client';

import type { ReactElement } from 'react';
import { Button, Chip, FieldGroup } from '@ruby/design';
import { neededChrome } from '@ruby/mobile-backend/needed-chrome';
import { useFeedback } from '@/shared/feedback/ToastProvider';
import { ask } from '@/shared/phone/bridge';
import { useStatus } from '@/shared/phone/PhoneProvider';
import { useRead } from '@/shared/phone/useRead';
import { PaperList } from '@/shared/printing/PaperList';
import { usePrinter } from '@/shared/printing/PrinterProvider';
import { Card } from '@/shared/ui/Card';
import styles from './ThisPhone.module.css';

const widths = [48, 42] as const;

export function PrinterCard(): ReactElement {
  const { state, problem, isPrinting, choose, print } = usePrinter();
  const { printer } = useStatus();
  const { say } = useFeedback();
  const { value } = useRead('readPrints', { orderId: null }, `${String(isPrinting)} ${printer.toCheck}`);
  const printTestPage = async (): Promise<void> => {
    if (await print('test_page', null)) say('Test page: Sent to printer');
  };
  if (state === 'unsupported') {
    return (
      <Card title="Bluetooth printer">
        <p>
          This phone cannot print yet. It needs Chrome {neededChrome} or newer for Android. You can sell without a
          printer.
        </p>
      </Card>
    );
  }
  const isChosen = state === 'chosen';
  return (
    <Card title="Bluetooth printer">
      <p>
        {isChosen
          ? 'A printer is chosen. It is connected only while a paper is sent.'
          : 'Pair the printer in the Bluetooth settings of Android first. Then choose it here. A printer that is only on the network cannot be used from a phone.'}
      </p>
      {problem !== null && (
        <p role="alert" className={styles['alert']}>
          Check printer. {problem}
        </p>
      )}
      <PaperList papers={value ?? []} />
      {isChosen && (
        <div className={styles['widths']}>
          <FieldGroup label="Letters in one line">
            {widths.map((columns) => (
              <Chip
                key={columns}
                isOn={printer.columns === columns}
                onChoose={() => void ask('choosePaperWidth', { columns })}
              >
                {String(columns)}
              </Chip>
            ))}
          </FieldGroup>
        </div>
      )}
      <div className={styles['buttons']}>
        <Button look={isChosen ? 'outline' : 'ink'} disabled={isPrinting} onClick={() => void choose()}>
          {isChosen ? 'Reconnect or change' : 'Choose printer'}
        </Button>
        {isChosen && (
          <Button look="ink" disabled={isPrinting} onClick={() => void printTestPage()}>
            Print a test page
          </Button>
        )}
      </div>
    </Card>
  );
}
