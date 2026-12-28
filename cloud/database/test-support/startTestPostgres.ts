import { randomBytes } from 'node:crypto';
import { chmod, mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';

/** Starts one real PostgreSQL 18 server for the whole test run and removes it afterwards. */
export default async function startTestPostgres(): Promise<() => Promise<void>> {
  const folder = await mkdtemp(join(tmpdir(), 'ruby-pos-postgres-'));
  const port = await findFreePort();
  const password = randomBytes(16).toString('hex');
  const messages: string[] = [];
  const server = new EmbeddedPostgres({
    databaseDir: join(folder, 'data'),
    port,
    user: 'postgres',
    password,
    persistent: false,
    createPostgresUser: process.getuid?.() === 0,
    initdbFlags: ['--encoding=UTF8', '--locale=C'],
    postgresFlags: ['-c', 'max_connections=200', '-c', 'listen_addresses=127.0.0.1'],
    onLog: (message) => messages.push(message),
    onError: (message) => messages.push(String(message)),
  });
  if (process.getuid?.() === 0) await chmod(folder, 0o755);
  try {
    await server.initialise();
    await server.start();
  } catch (error) {
    throw new Error(`The test PostgreSQL did not start: ${messages.join('')}`, { cause: error });
  }

  const admin = server.getPgClient('postgres', '127.0.0.1');
  await admin.connect();
  await admin.query(await readFile(new URL('../setup/createRoles.sql', import.meta.url), 'utf8'));
  await admin.query(`ALTER ROLE ruby_owner PASSWORD '${password}'`);
  await admin.query(`ALTER ROLE ruby_api PASSWORD '${password}'`);
  await admin.end();

  process.env['TEST_POSTGRES_PORT'] = String(port);
  process.env['TEST_POSTGRES_PASSWORD'] = password;
  return async () => {
    await server.stop();
    await rm(folder, { recursive: true, force: true });
  };
}

async function findFreePort(): Promise<number> {
  const probe = createServer();
  await new Promise<void>((resolve) => probe.listen(0, '127.0.0.1', resolve));
  const { port } = probe.address() as AddressInfo;
  await new Promise((resolve) => probe.close(resolve));
  return port;
}
