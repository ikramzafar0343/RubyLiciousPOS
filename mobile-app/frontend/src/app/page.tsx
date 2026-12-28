import { Suspense, type ReactElement } from 'react';
import { PhoneScreen } from '@/features/shell/PhoneScreen';
import { Opening } from '@/features/shell/Opening';

/** One page. What it shows is in the address after the question mark. */
export default function Page(): ReactElement {
  return (
    <Suspense fallback={<Opening />}>
      <PhoneScreen />
    </Suspense>
  );
}
