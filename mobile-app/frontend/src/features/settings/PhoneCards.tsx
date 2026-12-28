'use client';

import type { ReactElement } from 'react';
import { PrinterCard } from './PrinterCard';
import { ReviewCard } from './ReviewCard';
import { SyncCard } from './SyncCard';
import { UpdateCard } from './UpdateCard';

/** The app, the internet and the printer of this phone. */
export const PhoneCards = (): ReactElement => (
  <>
    <UpdateCard />
    <SyncCard />
    <ReviewCard />
    <PrinterCard />
  </>
);
