'use client';

import type { ReactElement } from 'react';
import { Icon, IconButton } from '@ruby/design';
import { ShiftCards } from '@/features/shifts/ShiftCards';
import { goBack } from '@/shared/navigation/useView';
import { useStatus } from '@/shared/phone/PhoneProvider';
import { PrinterCard } from './PrinterCard';
import { ReviewCard } from './ReviewCard';
import { SyncCard } from './SyncCard';
import styles from './ThisPhone.module.css';
import { UpdateCard } from './UpdateCard';

/** Internet, shift, printer and app of this phone. It opens from the connection button. */
export default function ThisPhone(): ReactElement {
  const { phoneName } = useStatus();
  return (
    <>
      <header className={styles['header']}>
        <IconButton label="Back" onClick={() => goBack('menu')}>
          <Icon name="back" weight={1.8} />
        </IconButton>
        <h1 className={styles['title']}>This phone, {phoneName}</h1>
      </header>
      <main className={styles['cards']}>
        <UpdateCard />
        <SyncCard />
        <ReviewCard />
        <ShiftCards />
        <PrinterCard />
      </main>
    </>
  );
}
