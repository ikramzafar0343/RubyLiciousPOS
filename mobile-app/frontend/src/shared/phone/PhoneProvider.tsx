'use client';

import { createContext, useContext, useEffect, useSyncExternalStore, type ReactElement, type ReactNode } from 'react';
import type { PhoneStatus, Staff } from '@ruby/mobile-backend/bridge';
import { ask, listenToPhone, presentState, starting, type WindowState } from './bridge';

const StateContext = createContext<WindowState>(starting);
const touchEveryMs = 10_000;
const getStarting = (): WindowState => starting;

/** Keeps the status of this phone up to date for every screen. */
export function PhoneProvider({ children }: { readonly children: ReactNode }): ReactElement {
  const state = useSyncExternalStore(listenToPhone, presentState, getStarting);

  // Working on the phone keeps the person signed in. An unused phone locks by itself.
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

  // These are only hints that the internet may be back. Only an answer of the cloud counts as online (PWA-18).
  useEffect(() => {
    const wake = (): void => {
      if (document.visibilityState === 'visible') void ask('wake', null);
    };
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('online', wake);
    return () => {
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('online', wake);
    };
  }, []);

  return <StateContext value={state}>{children}</StateContext>;
}

export const useWindowState = (): WindowState => useContext(StateContext);

export function useStatus(): PhoneStatus {
  const state = useContext(StateContext);
  if (state.kind !== 'open') throw new Error('The status of the phone is not known yet');
  return state.status;
}

/** The person who is signed in. Use it only on screens that are hidden while the phone is locked. */
export function useStaff(): Staff {
  const { staff } = useStatus();
  if (!staff) throw new Error('Nobody is signed in');
  return staff;
}
