'use client';

import type { ReactElement } from 'react';
import { Message, Welcome } from '@/features/login/Welcome';

/** A fault of a screen never touches the orders, which are saved outside of the screens. */
export default function ScreenFault(): ReactElement {
  return (
    <Welcome text="Something went wrong.">
      <Message title="Open the app again" button="Open again" onPress={() => window.location.reload()}>
        A part of the screen stopped. Your saved orders and the present order are safe.
      </Message>
    </Welcome>
  );
}
