'use client';

import type { ReactElement } from 'react';
import { Button } from '@ruby/design';
import { useCartState } from '@/shared/cart/CartProvider';
import { usePrinter } from '@/shared/printing/PrinterProvider';
import { Card } from '@/shared/ui/Card';
import { startUpdate, useIsUpdateReady } from '@/shared/update/appUpdate';
import styles from './ThisPhone.module.css';

/** A new version starts only after a tap, and never in the middle of an order or a print (PWA-05). */
export function UpdateCard(): ReactElement | null {
  const isReady = useIsUpdateReady();
  const { cart } = useCartState();
  const { isPrinting } = usePrinter();
  if (!isReady) return null;
  const isBusy = isPrinting || (cart?.lines.length ?? 0) > 0;
  return (
    <Card title="New version">
      <p>
        {isBusy
          ? 'Finish, hold or clear the present order first. Then you can start the new version.'
          : 'A new version of the app is ready. It starts in a few seconds. You type your PIN again.'}
      </p>
      <div className={styles['buttons']}>
        <Button look="ink" disabled={isBusy} onClick={startUpdate}>
          Update
        </Button>
      </div>
    </Card>
  );
}
