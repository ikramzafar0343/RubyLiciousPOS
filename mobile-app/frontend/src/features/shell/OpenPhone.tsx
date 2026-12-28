'use client';

import type { ReactElement } from 'react';
import { ApprovalProvider } from '@/shared/approval/ApprovalProvider';
import { CartProvider } from '@/shared/cart/CartProvider';
import { MenuProvider } from '@/shared/menu/MenuProvider';
import { PrinterProvider } from '@/shared/printing/PrinterProvider';
import { Modules } from './Modules';

/** The phone while somebody is signed in and a shift is open. */
export default function OpenPhone(): ReactElement {
  return (
    <ApprovalProvider>
      <MenuProvider>
        <CartProvider>
          <PrinterProvider>
            <Modules />
          </PrinterProvider>
        </CartProvider>
      </MenuProvider>
    </ApprovalProvider>
  );
}
