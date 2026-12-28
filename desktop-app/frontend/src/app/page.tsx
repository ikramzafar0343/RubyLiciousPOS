'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

/** The app always opens on the Sale screen. */
export default function Page(): null {
  const router = useRouter();
  useEffect(() => router.replace('/sale/'), [router]);
  return null;
}
