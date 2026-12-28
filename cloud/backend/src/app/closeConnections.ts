import type { FastifyInstance } from 'fastify';

const checkEveryMs = 25;
/** Longer than the slowest allowed request (8 seconds). */
const longestWaitMs = 9_000;

/**
 * Makes shutdown finish. Node waits for ever for a client that connected but never sent a request, so once
 * the current requests are answered, or the time is up, every connection is closed.
 */
export function closeConnectionsOnShutdown(app: FastifyInstance): void {
  let active = 0;
  app.addHook('onRequest', (_request, _reply, done) => {
    active += 1;
    done();
  });
  app.addHook('onResponse', (_request, _reply, done) => {
    active -= 1;
    done();
  });
  app.addHook('preClose', (done) => {
    const deadline = performance.now() + longestWaitMs;
    const timer = setInterval(() => {
      if (active > 0 && performance.now() < deadline) return;
      app.server.closeAllConnections();
    }, checkEveryMs);
    app.server.once('close', () => clearInterval(timer));
    done();
  });
}
