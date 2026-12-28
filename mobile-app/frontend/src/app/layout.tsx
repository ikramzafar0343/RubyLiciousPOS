import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import type { ReactElement, ReactNode } from 'react';
import '@ruby/design/tokens.css';
import '@ruby/design/base.css';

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

export const metadata: Metadata = {
  title: 'Ruby Licious POS',
  manifest: '/manifest.webmanifest',
  icons: { icon: '/icons/icon-192.png' },
  // Numbers on the screens are prices and orders, not phone numbers to call.
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  interactiveWidget: 'resizes-content',
  themeColor: '#17110D',
};

export default function RootLayout({ children }: { readonly children: ReactNode }): ReactElement {
  return (
    <html lang="en" className={`${urbanist.variable} ${jakarta.variable}`}>
      <body>{children}</body>
    </html>
  );
}
