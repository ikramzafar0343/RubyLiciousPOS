'use client';

import { lazy, Suspense, useEffect, type ReactElement } from 'react';
import { FirstSync } from '@/features/login/FirstSync';
import { FirstManagerForm } from '@/features/login/FirstManagerForm';
import { LockScreen } from '@/features/login/LockScreen';
import { SetupForm } from '@/features/login/SetupForm';
import { StartAlone } from '@/features/login/StartAlone';
import { Message, Welcome } from '@/features/login/Welcome';
import { StartShiftForm } from '@/features/shifts/StartShiftForm';
import { ToastProvider } from '@/shared/feedback/ToastProvider';
import { isAndroidApp } from '@/shared/phone/androidApp';
import { PhoneProvider, useStatus, useWindowState } from '@/shared/phone/PhoneProvider';
import { Opening } from './Opening';

/** The selling screens come after the lock screen, so the app opens sooner. They load while the PIN is typed. */
const loadOpenPhone = () => import('./OpenPhone');
const OpenPhone = lazy(loadOpenPhone);

export function PhoneScreen(): ReactElement {
  return (
    <PhoneProvider>
      <ToastProvider>
        <PresentWindow />
      </ToastProvider>
    </PhoneProvider>
  );
}

const openAgain = (): void => window.location.reload();

function PresentWindow(): ReactElement {
  const state = useWindowState();
  switch (state.kind) {
    case 'starting':
      return <Opening />;
    case 'openElsewhere':
      return (
        <Welcome text="Only one window can sell.">
          <Message title="POS is already open">
            Ruby Licious is open in another window of this phone. Close that window, and this one goes on by itself.
          </Message>
        </Welcome>
      );
    case 'closed':
      return (
        <Welcome text="A new version was started.">
          <Message title="Open the app again" button="Open again" onPress={openAgain}>
            Another window started a newer version of the app. Your orders are safe.
          </Message>
        </Welcome>
      );
    case 'noStorage':
      return (
        <Welcome text="This phone cannot save orders now.">
          <Message title="Do not sell on this phone yet" button="Try again" onPress={openAgain}>
            {state.message}.
          </Message>
        </Welcome>
      );
    case 'open':
      return <PresentPhase />;
  }
}

/** While the phone is locked the modules are not on the page at all. The unfinished cart is saved on the phone. */
function PresentPhase(): ReactElement {
  const { phase } = useStatus();
  useEffect(() => void loadOpenPhone(), []);
  switch (phase) {
    case 'setup':
      return <Welcome text="First start of this phone.">{isAndroidApp() ? <StartAlone /> : <SetupForm />}</Welcome>;
    case 'firstManager':
      return (
        <Welcome text="First start of this phone.">
          <FirstManagerForm />
        </Welcome>
      );
    case 'firstSync':
    case 'noStaff':
      return (
        <Welcome text="First start of this phone.">
          <FirstSync />
        </Welcome>
      );
    case 'locked':
      return <LockScreen />;
    case 'startShift':
      return (
        <Welcome text="No shift is open.">
          <StartShiftForm />
        </Welcome>
      );
    case 'ready':
      return (
        <Suspense fallback={<Opening />}>
          <OpenPhone />
        </Suspense>
      );
  }
}
