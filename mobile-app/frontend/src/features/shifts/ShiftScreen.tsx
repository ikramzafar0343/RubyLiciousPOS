'use client';

import type { ReactElement } from 'react';
import { Header } from '@/shared/ui/Header';
import module from '@/shared/ui/Module.module.css';
import { ShiftCards } from './ShiftCards';

/** The cash of this phone: what should be there, what was put in or taken out, and the end of the shift. */
export default function ShiftScreen(): ReactElement {
  return (
    <>
      <Header title="Shift" />
      <main className={module['cards']}>
        <ShiftCards />
      </main>
    </>
  );
}
