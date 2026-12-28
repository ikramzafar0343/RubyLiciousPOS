import { buildServer } from './buildServer.ts';
import { readSettings } from './readSettings.ts';

const settings = await readSettings(process.env);
const app = buildServer(settings.server);

/** Stops taking requests, finishes the current ones, closes the database and exits. */
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, () => {
    app.log.info({ signal }, 'stopping');
    void app.close().then(
      () => app.log.info('stopped'),
      (error: unknown) => {
        app.log.error(error, 'stopping failed');
        process.exitCode = 1;
      },
    );
  });
}

await app.listen({ host: settings.host, port: settings.port });
