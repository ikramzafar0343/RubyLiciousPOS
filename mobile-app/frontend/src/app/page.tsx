import { Suspense, type ReactElement } from 'react';
import { PhoneScreen } from '@/features/shell/PhoneScreen';
import { Welcome } from '@/features/login/Welcome';

/** One page. What it shows is in the address after the question mark. */
export default function Page(): ReactElement {
  return (
    <Suspense fallback={<Welcome text="Opening…" />}>
      <PhoneScreen />
    </Suspense>
  );
}
