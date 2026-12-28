'use client';

import { useState, type ReactElement } from 'react';
import { createUuidV7, pinLengths } from '@ruby/business-rules';
import { Button, TextField } from '@ruby/design';
import { ask } from '@/shared/phone/bridge';
import { useSubmit } from '@/shared/phone/useSubmit';
import { isPinComplete, noPin, PinFields } from '@/shared/ui/PinFields';
import styles from './Welcome.module.css';

/** On a phone that works alone the first manager is made here. */
export function FirstManagerForm(): ReactElement {
  const [staffId] = useState(() => createUuidV7(new Date()));
  const [name, setName] = useState('');
  const [typed, setTyped] = useState(noPin);
  const { problem, isBusy, submit } = useSubmit(() =>
    ask('saveStaff', {
      form: { staffId, name: name.trim(), role: 'manager', isActive: true, newPin: typed.pin },
      manager: null,
    }),
  );
  return (
    <form className={styles['form']} onSubmit={submit}>
      <h2 className={styles['title']}>Add the first manager</h2>
      <p className={styles['help']}>
        A manager can add the other people and approve changes. Remember this PIN. Nobody can read it back.
      </p>
      <TextField label="Name" maxLength={60} value={name} onChange={setName} />
      <PinFields label="New PIN" length={pinLengths.manager} typed={typed} onChange={setTyped} />
      {problem !== null && (
        <p role="alert" className={styles['warning']}>
          {problem}
        </p>
      )}
      <Button
        type="submit"
        look="ink"
        size="large"
        isWide
        disabled={isBusy || name.trim() === '' || !isPinComplete(typed, pinLengths.manager)}
      >
        {isBusy ? 'Saving…' : 'Save manager'}
      </Button>
    </form>
  );
}
