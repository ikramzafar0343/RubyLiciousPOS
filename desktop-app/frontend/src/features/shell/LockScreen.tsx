'use client';

import { useRouter } from 'next/navigation';
import { useState, type ReactElement } from 'react';
import { pinLengths } from '@ruby/business-rules';
import { PinPad } from '@ruby/design';
import { PeoplePicker } from '@/shared/approval/PeoplePicker';
import { usePinWait } from '@/shared/approval/usePinWait';
import { ask } from '@/shared/counter/bridge';
import { useStatus } from '@/shared/counter/CounterProvider';
import { countText } from '@/shared/format/text';
import { useFeedback } from '@/shared/feedback/ToastProvider';
import styles from './Forms.module.css';
import { Welcome } from './Welcome';

export function LockScreen(): ReactElement {
  const { people, shift, openOrders } = useStatus();
  const [chosenId, setChosenId] = useState('');
  const person = people.find(({ staffId }) => staffId === chosenId) ?? people[0];
  const wait = usePinWait();
  const { warn } = useFeedback();
  const router = useRouter();

  const signIn = async (staffId: string, pin: string): Promise<void> => {
    const answer = await ask('signIn', { staffId, pin });
    if (!answer.ok) warn(answer.message);
    else if (answer.value.kind === 'signedIn') router.replace('/sale/');
    else wait.wrongPin(answer.value.waitSeconds, 'Wrong PIN. Try again.');
  };

  return (
    <Welcome text={shift ? `${countText(openOrders, 'order is', 'orders are')} waiting.` : 'No shift is open.'}>
      <div>
        <h2 className={styles['question']}>Who is at the counter?</h2>
        <PeoplePicker
          people={people}
          chosenId={person?.staffId ?? ''}
          onChoose={(staffId) => {
            setChosenId(staffId);
            wait.clear();
          }}
        />
        {person ? (
          <PinPad
            key={person.staffId}
            length={pinLengths[person.role]}
            onPin={(pin) => signIn(person.staffId, pin)}
            message={wait.message}
            isStopped={wait.isWaiting}
          />
        ) : (
          <p role="alert" className={styles['help']}>
            Nobody can sign in on this PC yet. Connect it to the internet, so it can read the staff list.
          </p>
        )}
      </div>
    </Welcome>
  );
}
