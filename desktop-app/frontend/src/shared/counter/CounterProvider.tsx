'use client';

import { createContext, useContext, useEffect, useState, type ReactElement, type ReactNode } from 'react';
import type { CounterStatus, Staff } from '@ruby/desktop-backend/bridge';
import { ask, thisCounter } from './bridge';

const StatusContext = createContext<CounterStatus | null>(null);
const touchEveryMs = 10_000;

/** Keeps the status of this PC up to date for every screen. */
export function CounterProvider({ children }: { readonly children: ReactNode }): ReactElement {
  const [status, setStatus] = useState<CounterStatus | null>(null);

  useEffect(() => {
    const stop = thisCounter().onStatus(setStatus);
    void ask('readStatus', null).then((answer) => {
      if (answer.ok) setStatus(answer.value);
    });
    return stop;
  }, []);

  // Working at the counter keeps the person signed in. An unused counter locks by itself.
  useEffect(() => {
    let lastTouch = 0;
    const touch = (event: Event): void => {
      if (event.timeStamp - lastTouch < touchEveryMs) return;
      lastTouch = event.timeStamp;
      void ask('touch', null);
    };
    window.addEventListener('pointerdown', touch);
    window.addEventListener('keydown', touch);
    return () => {
      window.removeEventListener('pointerdown', touch);
      window.removeEventListener('keydown', touch);
    };
  }, []);

  return <StatusContext value={status}>{children}</StatusContext>;
}

/** Null only until the PC has answered for the first time. */
export function useMaybeStatus(): CounterStatus | null {
  return useContext(StatusContext);
}

export function useStatus(): CounterStatus {
  const status = useContext(StatusContext);
  if (!status) throw new Error('The status of the counter is not known yet');
  return status;
}

/** The person who is signed in. Use it only on screens that are hidden while the counter is locked. */
export function useStaff(): Staff {
  const { staff } = useStatus();
  if (!staff) throw new Error('Nobody is signed in');
  return staff;
}
