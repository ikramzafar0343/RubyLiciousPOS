'use client';

import { useState, type ReactElement } from 'react';
import { pinLengths } from '@ruby/business-rules';
import { PinPad } from '@ruby/design';
import { countText } from '@ruby/orders';
import { StorageNotes } from '@/features/settings/StorageNotes';
import { PeoplePicker } from '@/shared/approval/PeoplePicker';
import { usePinWait } from '@/shared/approval/usePinWait';
import { useFeedback } from '@/shared/feedback/ToastProvider';
import { replaceWith } from '@/shared/navigation/useView';
import { ask } from '@/shared/phone/bridge';
import { useStatus } from '@/shared/phone/PhoneProvider';
import { Welcome } from './Welcome';
import styles from './Welcome.module.css';

export function LockScreen(): ReactElement {
  const { people, shift, openOrders } = useStatus();
  const [chosenId, setChosenId] = useState('');
  const person = people.find(({ staffId }) => staffId === chosenId) ?? people.find(({ hasPin }) => hasPin) ?? people[0];
  const wait = usePinWait();
  const { warn } = useFeedback();

  const signIn = async (staffId: string, pin: string): Promise<void> => {
    const answer = await ask('signIn', { staffId, pin });
    if (!answer.ok) warn(answer.message);
    else if (answer.value.kind === 'signedIn') replaceWith('menu');
    else wait.wrongPin(answer.value.waitSeconds, 'Wrong PIN. Try again.');
  };

  return (
    <Welcome text={shift ? `${countText(openOrders, 'order is', 'orders are')} waiting.` : 'No shift is open.'}>
      <h2 className={styles['question']}>Who is selling?</h2>
      <PeoplePicker
        people={people}
        chosenId={person?.staffId ?? ''}
        onChoose={(staffId) => {
          setChosenId(staffId);
          wait.clear();
        }}
      />
      {person?.hasPin === true && (
        <PinPad
          key={person.staffId}
          length={pinLengths[person.role]}
          onPin={(pin) => signIn(person.staffId, pin)}
          message={wait.message}
          isStopped={wait.isWaiting}
        />
      )}
      {person?.hasPin === false && (
        <p role="alert" className={styles['help']}>
          The PIN of {person.name} does not work on phones yet. A manager types a PIN for {person.name} again in the
          counter app, in Settings. Then it works here too.
        </p>
      )}
      <StorageNotes />
    </Welcome>
  );
}
