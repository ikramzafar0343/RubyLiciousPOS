'use client';

import { useSearchParams } from 'next/navigation';
import { useMemo } from 'react';

const views = ['menu', 'order', 'orders', 'phone'] as const;
export type View = (typeof views)[number];
const panels = ['papers', 'edit', 'cancel', 'delete'] as const;
export type OrderPanel = (typeof panels)[number];

export interface Place {
  readonly view: View;
  readonly panel: OrderPanel | null;
  readonly orderId: string | null;
}

/** The place in the app is in the address, so the back button of Android works everywhere. */
export function useView(): Place {
  const query = useSearchParams();
  return useMemo(() => {
    const orderId = query.get('order');
    return {
      view: views.find((name) => name === query.get('view')) ?? 'menu',
      panel: orderId === null ? null : (panels.find((name) => name === query.get('panel')) ?? null),
      orderId,
    };
  }, [query]);
}

interface Kept {
  /** How many steps of this app lie behind this one. */
  readonly depth?: number;
}
const depthNow = (): number => (window.history.state as Kept | null)?.depth ?? 0;

function addressOf(view: View, panel?: OrderPanel, orderId?: string): string {
  const query = new URLSearchParams();
  if (view !== 'menu') query.set('view', view);
  if (panel !== undefined && orderId !== undefined) {
    query.set('panel', panel);
    query.set('order', orderId);
  }
  const text = query.toString();
  return text === '' ? '/' : `/?${text}`;
}

/** One step forward. The back button returns from it. */
export function goTo(view: View, panel?: OrderPanel, orderId?: string): void {
  window.history.pushState({ depth: depthNow() + 1 }, '', addressOf(view, panel, orderId));
}

/** Another screen instead of this one. */
export function replaceWith(view: View, panel?: OrderPanel, orderId?: string): void {
  window.history.replaceState({ depth: depthNow() }, '', addressOf(view, panel, orderId));
}

/** Closes what is open. `parent` is shown when the app was started on this place. */
export function goBack(parent: View): void {
  if (depthNow() > 0) window.history.back();
  else replaceWith(parent);
}
