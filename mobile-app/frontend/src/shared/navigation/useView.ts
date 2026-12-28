'use client';

import { useSearchParams } from 'next/navigation';
import { useMemo } from 'react';

const views = [
  'menu',
  'order',
  'orders',
  'products',
  'stock',
  'dashboard',
  'shift',
  'staff',
  'activity',
  'settings',
  'phone',
] as const;
export type View = (typeof views)[number];
/** What lies over a screen. `modules` is the side menu. */
const panels = ['modules', 'add', 'papers', 'edit', 'cancel', 'delete'] as const;
export type Panel = (typeof panels)[number];

export interface Place {
  readonly view: View;
  readonly panel: Panel | null;
  /** The order, product, stock item or person that the panel is about. */
  readonly recordId: string | null;
}

/** The place in the app is in the address, so the back button of Android works everywhere. */
export function useView(): Place {
  const query = useSearchParams();
  return useMemo(
    () => ({
      view: views.find((name) => name === query.get('view')) ?? 'menu',
      panel: panels.find((name) => name === query.get('panel')) ?? null,
      recordId: query.get('id'),
    }),
    [query],
  );
}

interface Kept {
  /** How many steps of this app lie behind this one. */
  readonly depth?: number;
}
const depthNow = (): number => (window.history.state as Kept | null)?.depth ?? 0;

function addressOf(view: View, panel?: Panel, recordId?: string): string {
  const query = new URLSearchParams();
  if (view !== 'menu') query.set('view', view);
  if (panel !== undefined) query.set('panel', panel);
  if (recordId !== undefined) query.set('id', recordId);
  const text = query.toString();
  return text === '' ? '/' : `/?${text}`;
}

/** One step forward. The back button returns from it. */
export function goTo(view: View, panel?: Panel, recordId?: string): void {
  window.history.pushState({ depth: depthNow() + 1 }, '', addressOf(view, panel, recordId));
}

/** Another screen instead of this one. */
export function replaceWith(view: View, panel?: Panel, recordId?: string): void {
  window.history.replaceState({ depth: depthNow() }, '', addressOf(view, panel, recordId));
}

/** Closes what is open. `parent` is shown when the app was started on this place. */
export function goBack(parent: View): void {
  if (depthNow() > 0) window.history.back();
  else replaceWith(parent);
}

/** Opens one part of the app. The menu of dishes always lies one step behind it, however many parts were open. */
export function openModule(view: View): void {
  const target = view === 'menu' ? 0 : 1;
  const steps = depthNow() - target;
  if (steps < 0) goTo(view);
  else if (steps === 0) replaceWith(view);
  else {
    window.addEventListener('popstate', () => replaceWith(view), { once: true });
    window.history.go(-steps);
  }
}
