/**
 * Keeps the app itself on the phone, so it opens without internet (PWA-02). The build puts the list of files in front
 * of this code. It never touches `/api`: orders and logins are saved by the app, not here (PWA-03).
 */
declare const appFiles: Readonly<Record<string, string>>;

interface LongEvent extends Event {
  waitUntil(work: Promise<unknown>): void;
}
interface AskEvent extends LongEvent {
  readonly request: Request;
  respondWith(answer: Promise<Response>): void;
}
interface ServiceWorkerScope {
  readonly location: Location;
  readonly clients: { claim(): Promise<void> };
  skipWaiting(): Promise<void>;
  addEventListener(kind: 'install' | 'activate', listen: (event: LongEvent) => void): void;
  addEventListener(kind: 'message', listen: (event: MessageEvent<unknown>) => void): void;
  addEventListener(kind: 'fetch', listen: (event: AskEvent) => void): void;
}

const worker = globalThis as unknown as ServiceWorkerScope;
const cacheName = 'ruby-licious-pos-app';

/** The present and the next version share one cache, because a file is kept under its address and its content. */
const keyOf = (path: string, hash: string): string => `${path}?v=${hash}`;

worker.addEventListener('install', (event) => event.waitUntil(loadThisVersion()));
worker.addEventListener('activate', (event) => event.waitUntil(removeOldVersions().then(() => worker.clients.claim())));
worker.addEventListener('message', ({ data }) => {
  // Only the app says when: after a tap, and never in the middle of an order (PWA-05).
  if (data === 'startNewVersion') void worker.skipWaiting();
});
worker.addEventListener('fetch', (event) => {
  const { request } = event;
  const { origin, pathname } = new URL(request.url);
  if (request.method !== 'GET' || origin !== worker.location.origin || pathname.startsWith('/api/')) return;
  if (request.mode === 'navigate') event.respondWith(answer('/', request));
  else if (pathname in appFiles) event.respondWith(answer(pathname, request));
});

async function answer(path: string, request: Request): Promise<Response> {
  const cache = await caches.open(cacheName);
  const kept = await cache.match(keyOf(path, appFiles[path] ?? ''));
  if (!kept) return fetch(request);
  // The part of the app that saves orders is started with settings behind the # of its address. Chrome takes the
  // address from the kept answer, where they are missing, unless the answer has no address of its own.
  return request.destination === 'worker' ? new Response(kept.body, { headers: kept.headers }) : kept;
}

/** All files or none: a half loaded version never starts. Files that did not change are not loaded again. */
async function loadThisVersion(): Promise<void> {
  const cache = await caches.open(cacheName);
  await Promise.all(
    Object.entries(appFiles).map(async ([path, hash]) => {
      const key = keyOf(path, hash);
      if (await cache.match(key)) return;
      const response = await fetch(path, { cache: 'no-cache', redirect: 'error' });
      const content = await response.clone().arrayBuffer();
      // The server may have been updated in between. Files of two versions must not be mixed.
      if (!response.ok || (await hashOf(content)) !== hash) throw new Error(`${path} is not from this version`);
      await cache.put(key, response);
    }),
  );
}

async function removeOldVersions(): Promise<void> {
  const cache = await caches.open(cacheName);
  const present = new Set(Object.entries(appFiles).map(([path, hash]) => keyOf(path, hash)));
  for (const { url } of await cache.keys()) {
    const { pathname, search } = new URL(url);
    if (!present.has(pathname + search)) await cache.delete(url);
  }
}

async function hashOf(content: ArrayBuffer): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', content));
  return Array.from(bytes.subarray(0, 10), (byte) => byte.toString(16).padStart(2, '0')).join('');
}
