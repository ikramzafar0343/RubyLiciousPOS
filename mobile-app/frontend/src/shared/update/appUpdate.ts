'use client';

import { useSyncExternalStore } from 'react';
import { isAndroidApp } from '@/shared/phone/androidApp';

let waiting: ServiceWorker | null = null;
let hasFailed = false;
let hasStarted = false;
const listeners = new Set<() => void>();
const lookEveryMs = 60 * 60_000;

/**
 * Keeps the app itself on the phone, so it opens without internet. A new version is loaded quietly and then waits.
 * It never starts by itself (PWA-05).
 */
async function start(): Promise<void> {
  const { serviceWorker } = navigator;
  const wasControlled = serviceWorker.controller !== null;
  serviceWorker.addEventListener('controllerchange', () => {
    if (wasControlled) window.location.reload();
  });
  const registration = await serviceWorker.register('/service-worker.js', { updateViaCache: 'none' });
  const look = (): void => {
    waiting = registration.waiting;
    for (const listen of listeners) listen();
  };
  registration.addEventListener('updatefound', () => registration.installing?.addEventListener('statechange', look));
  look();
  // Without internet this fails, and the next time is soon enough.
  const update = (): void => void registration.update().catch(() => undefined);
  setInterval(update, lookEveryMs);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') update();
  });
}

function listenToUpdate(listen: () => void): () => void {
  listeners.add(listen);
  // The Android app has its files inside, and Android installs its new versions.
  if (!hasStarted && process.env.NODE_ENV === 'production' && !isAndroidApp()) {
    hasStarted = true;
    start().catch(() => {
      hasFailed = true;
      for (const tell of listeners) tell();
    });
  }
  return () => listeners.delete(listen);
}

/** True when a new version is on the phone and waits for a tap. */
export const useIsUpdateReady = (): boolean =>
  useSyncExternalStore(
    listenToUpdate,
    () => waiting !== null,
    () => false,
  );

/** True when the app cannot be kept on the phone, so it would not open without internet. */
export const useIsOfflineBroken = (): boolean =>
  useSyncExternalStore(
    listenToUpdate,
    () => hasFailed,
    () => false,
  );

/** The app opens again in the new version. Ask first that no cart, payment or print is open. */
export const startUpdate = (): void => waiting?.postMessage('startNewVersion');
