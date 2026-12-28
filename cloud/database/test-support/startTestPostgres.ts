import { readFile } from 'node:fs/promises';
import { openPostgres } from './postgresServer.ts';

/** Starts one PostgreSQL server for the whole test run and removes it afterwards. */
export default async function startTestPostgres(): Promise<() => Promise<void>> {
  const server = await openPostgres();
  await server.asAdmin(
    await readFile(new URL('../setup/createRoles.sql', import.meta.url), 'utf8'),
    `ALTER ROLE ruby_owner PASSWORD '${server.password}'`,
    `ALTER ROLE ruby_api PASSWORD '${server.password}'`,
  );
  process.env['TEST_POSTGRES_PORT'] = String(server.port);
  process.env['TEST_POSTGRES_PASSWORD'] = server.password;
  return server.stop;
}
