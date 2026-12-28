import type { NextConfig } from 'next';

/** The screens are plain files inside the app. There is no web server on the PC. */
const config: NextConfig = {
  output: 'export',
  trailingSlash: true,
  reactStrictMode: true,
  poweredByHeader: false,
  devIndicators: false,
  images: { unoptimized: true },
  transpilePackages: [
    '@ruby/business-rules',
    '@ruby/contracts',
    '@ruby/design',
    '@ruby/desktop-backend',
    '@ruby/orders',
  ],
  outputFileTracingRoot: new URL('../..', import.meta.url).pathname,
  turbopack: { root: new URL('../..', import.meta.url).pathname },
};

export default config;
