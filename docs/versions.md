# Versions

Exact versions are pinned in the `package.json` files and `pnpm-lock.yaml`.

| Tool | Version | Status |
|---|---|---|
| Node.js | 22.24.0 and 24.24.0 | All tests pass on both |
| pnpm | 10.28.0 | Pinned |
| TypeScript | 6.0.3 | Pinned. The typed lint rules do not support 7 yet |
| ESLint, typescript-eslint | 10.17.0, 8.77.0 | Pinned, zero warnings |
| Prettier | 3.10.3 | Pinned |
| Vitest | 5.1.2 | Pinned. Replaces Node's own test runner |
| Electron | 45.8.2 (Node 24.24.0) | The app and the PC tests run inside it on Linux |
| Next.js, React | 16.5.3, 19.3.1 | Pinned. Screens, exported as plain files |
| esbuild | 0.28.2 | Pinned. Packs the counter's own code |
| Playwright (`playwright-core`) | 1.63.0 | Pinned, tests only. Drives the real app window and the phone app in Chromium |
| better-sqlite3 | 13.2.0 (SQLite 3.54.1) | Pinned. Used by the counter |
| koffi | 3.5.1 | Pinned. Sends print bytes to the Windows print service. Tried in Wine only |
| electron-builder | 26.18.0 | Pinned. Packs the app and makes the Windows installer |
| `@electron/fuses` | 2.1.3 | Pinned. Checks the safety switches in the finished program |
| Android Gradle plugin, Gradle | 8.13.2, 8.14.9 | Pinned plugin. Builds the Android app with Java 21 and SDK 36 |
| Fastify, pg | 5.12.10, 8.23.1 | Pinned. Used by the cloud API |
| fake-indexeddb | 6.2.9 | Pinned, tests only. The storage of Chrome, for tests without a browser |
| TypeBox, Ajv | 1.4.13, 8.21.0 | Pinned. Data formats and their checks |
| PostgreSQL | 18.7 | Tests start their own copy (`embedded-postgres` 18.7.0-beta.19, tests only) |
