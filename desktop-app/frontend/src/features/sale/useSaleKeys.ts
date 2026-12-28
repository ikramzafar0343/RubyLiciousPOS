'use client';

import { useEffect } from 'react';

const targets: Readonly<Record<string, string>> = { F2: 'menu-search', F4: 'cash-received' };

/** F2 jumps to the search and F4 to the cash, so a sale needs no mouse (UI-26). */
export function useSaleKeys(): void {
  useEffect(() => {
    const press = (event: KeyboardEvent): void => {
      const id = targets[event.key];
      const field = id === undefined ? null : document.getElementById(id);
      if (!(field instanceof HTMLInputElement) || document.querySelector('dialog[open]')) return;
      event.preventDefault();
      field.focus();
      field.select();
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, []);
}
