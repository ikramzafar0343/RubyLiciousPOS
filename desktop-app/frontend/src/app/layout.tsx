import type { Metadata } from 'next';
import localFont from 'next/font/local';
import type { ReactElement, ReactNode } from 'react';
import '@ruby/design/tokens.css';
import '@ruby/design/base.css';
import { CounterScreen } from '@/features/shell/CounterScreen';

const urbanist = localFont({
  src: '../../../../shared/design/fonts/urbanist.woff2',
  weight: '500 700',
  variable: '--font-urbanist',
});
const jakarta = localFont({
  src: '../../../../shared/design/fonts/plus-jakarta-sans.woff2',
  weight: '500 700',
  variable: '--font-jakarta',
});

export const metadata: Metadata = { title: 'Ruby Licious POS' };

export default function RootLayout({ children }: { readonly children: ReactNode }): ReactElement {
  return (
    <html lang="en" className={`${urbanist.variable} ${jakarta.variable}`}>
      <body>
        <CounterScreen>{children}</CounterScreen>
      </body>
    </html>
  );
}
