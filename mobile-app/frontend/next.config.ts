import type { NextConfig } from 'next';
import app from './package.json' with { type: 'json' };

const root = new URL('../..', import.meta.url).pathname;

/** The app is plain files. The cloud server gives them out, and the service worker keeps them on the phone. */
const config: NextConfig = {
  output: 'export',
  trailingSlash: true,
  reactStrictMode: true,
  poweredByHeader: false,
  devIndicators: false,
  env: { appVersion: app.version },
  images: { unoptimized: true },
  transpilePackages: [
    '@ruby/business-rules',
    '@ruby/contracts',
    '@ruby/design',
    '@ruby/mobile-backend',
    '@ruby/mobile-database',
    '@ruby/orders',
    '@ruby/receipt',
    '@ruby/sync',
  ],
  outputFileTracingRoot: root,
  turbopack: { root },
};

export default config;
