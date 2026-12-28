'use client';

import type { ReactElement, ReactNode } from 'react';
import { ApprovalProvider } from '@/shared/approval/ApprovalProvider';
import { CartProvider } from '@/shared/cart/CartProvider';
import { CounterProvider, useMaybeStatus } from '@/shared/counter/CounterProvider';
import { ToastProvider } from '@/shared/feedback/ToastProvider';
import { MenuProvider } from '@/shared/menu/MenuProvider';
import { AppFrame } from './AppFrame';
import { FirstManagerForm } from './FirstManagerForm';
import { FirstSync } from './FirstSync';
import { LockScreen } from './LockScreen';
import { SetupForm } from './SetupForm';
import { StartShiftForm } from './StartShiftForm';
import { Welcome } from './Welcome';

/** Everything around the seven modules. */
export function CounterScreen({ children }: { readonly children: ReactNode }): ReactElement {
  return (
    <CounterProvider>
      <ToastProvider>
        <CurrentPhase>{children}</CurrentPhase>
      </ToastProvider>
    </CounterProvider>
  );
}

/** While the counter is locked the modules are not on the page at all. The unfinished cart is saved on the PC. */
function CurrentPhase({ children }: { readonly children: ReactNode }): ReactElement {
  const status = useMaybeStatus();
  switch (status?.phase) {
    case undefined:
      return <Welcome text="Opening…" />;
    case 'setup':
      return (
        <Welcome text="First start of this PC.">
          <SetupForm />
        </Welcome>
      );
    case 'firstSync':
      return (
        <Welcome text="First start of this PC.">
          <FirstSync />
        </Welcome>
      );
    case 'firstManager':
      return (
        <Welcome text="First start of this PC.">
          <FirstManagerForm />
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
        <ApprovalProvider>
          <MenuProvider>
            <CartProvider>
              <AppFrame>{children}</AppFrame>
            </CartProvider>
          </MenuProvider>
        </ApprovalProvider>
      );
  }
}
