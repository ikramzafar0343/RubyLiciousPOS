'use client';

import { useState, type ReactElement } from 'react';
import type { PrinterChoices } from '@ruby/desktop-backend/bridge';
import { Button, Chip, classNames, FieldGroup, Switch, TextField } from '@ruby/design';
import { ask } from '@/shared/counter/bridge';
import { useStatus } from '@/shared/counter/CounterProvider';
import { useSubmit } from '@/shared/counter/useSubmit';
import { useFeedback } from '@/shared/feedback/ToastProvider';
import { PapersToCheck } from '@/shared/printing/PapersToCheck';
import { mustCheckPrinter, printerState } from '@/shared/printing/printerText';
import { Card } from '@/shared/ui/Card';
import styles from './PrinterAndSync.module.css';
import { WindowsPrinters } from './WindowsPrinters';

const connections = [
  ['usb', 'USB'],
  ['network', 'Network (LAN)'],
  ['bluetooth', 'Bluetooth'],
] as const;
const paperColumns = [
  [48, '48 letters in a line'],
  [42, '42 letters in a line'],
] as const;
const switches = [
  ['printsReceipt', 'Print the customer receipt after payment'],
  ['printsKitchenTicket', 'Print the kitchen ticket when an order is sent'],
  ['printsShiftReport', 'Print the shift report when a shift is closed'],
  ['opensDrawer', 'Open the cash drawer when cash is taken or given'],
] as const;

interface PrinterCardProps {
  readonly saved: PrinterChoices;
  readonly onSaved: () => Promise<void>;
}

export function PrinterCard({ saved, onSaved }: PrinterCardProps): ReactElement {
  const { printer } = useStatus();
  const { say, warn } = useFeedback();
  const save = async (part: Partial<PrinterChoices>): Promise<void> => {
    const answer = await ask('savePrinterChoices', { ...saved, ...part });
    if (!answer.ok) warn(answer.message);
    await onSaved();
  };
  const printTestPage = async (): Promise<void> => {
    const answer = await ask('printTestPage', null);
    if (answer.ok) say('Look at the printer. A test page should come out.');
    else warn(answer.message);
  };
  const isGood = printer.isChosen && !mustCheckPrinter(printer);
  return (
    <Card title="80 mm printer" width="wide">
      <p role="status" className={classNames(styles['state'], isGood && styles['good'])}>
        {printerState(printer)}
      </p>
      <div className={styles['choices']}>
        <FieldGroup label="How it connects">
          {connections.map(([connection, label]) => (
            <Chip key={connection} isOn={saved.connection === connection} onChoose={() => void save({ connection })}>
              {label}
            </Chip>
          ))}
        </FieldGroup>
        {saved.connection === 'network' ? (
          <AddressForm key={saved.address} address={saved.address ?? ''} onSave={(address) => save({ address })} />
        ) : (
          <WindowsPrinters chosen={saved.printerName} onChoose={(printerName) => void save({ printerName })} />
        )}
        <FieldGroup label="Paper">
          {paperColumns.map(([columns, label]) => (
            <Chip key={columns} isOn={saved.columns === columns} onChoose={() => void save({ columns })}>
              {label}
            </Chip>
          ))}
        </FieldGroup>
        <div>
          <Button look="ink" size="medium" disabled={!printer.isChosen} onClick={() => void printTestPage()}>
            Print a test page
          </Button>
        </div>
      </div>
      <PapersToCheck />
      <div className={styles['switches']}>
        {switches.map(([key, label]) => (
          <Switch key={key} isRow isOn={saved[key]} label={label} onFlip={() => void save({ [key]: !saved[key] })}>
            {label}
          </Switch>
        ))}
      </div>
    </Card>
  );
}

interface AddressFormProps {
  readonly address: string;
  readonly onSave: (address: string | null) => Promise<void>;
}

function AddressForm({ address, onSave }: AddressFormProps): ReactElement {
  const [typed, setTyped] = useState(address);
  const wanted = typed.trim();
  const { isBusy, submit } = useSubmit(
    async () => {
      await onSave(wanted === '' ? null : wanted);
      return { ok: true, value: undefined } as const;
    },
    () => undefined,
  );
  return (
    <form className={styles['address']} onSubmit={submit}>
      <TextField
        label="Address of the printer"
        placeholder="192.168.1.50"
        maxLength={21}
        value={typed}
        onChange={setTyped}
      />
      <Button type="submit" size="medium" disabled={isBusy || wanted === address}>
        Save address
      </Button>
    </form>
  );
}
