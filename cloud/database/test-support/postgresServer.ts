import { randomBytes } from 'node:crypto';
import { chmod, mkdtemp, rm } from 'node:fs/promises';
import { createServer, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';

export interface PostgresServer {
  readonly port: number;
  /** Of its administrator `postgres`. */
  readonly password: string;
  readonly asAdmin: (...statements: string[]) => Promise<void>;
  readonly rows: (database: string, sql: string) => Promise<unknown[]>;
  readonly stop: () => Promise<void>;
}

/** Starts one real, empty PostgreSQL 18 server for tests. */
export async function openPostgres(): Promise<PostgresServer> {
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
  return {
    port,
    password,
    asAdmin: async (...statements) => {
      const admin = server.getPgClient('postgres', '127.0.0.1');
      await admin.connect();
      try {
        for (const statement of statements) await admin.query(statement);
      } finally {
        await admin.end();
      }
    },
    rows: async (database, sql) => {
      const admin = server.getPgClient(database, '127.0.0.1');
      await admin.connect();
      try {
        return (await admin.query<Record<string, unknown>>(sql)).rows;
      } finally {
        await admin.end();
      }
    },
    stop: async () => {
      await server.stop();
      await rm(folder, { recursive: true, force: true });
    },
  };
}

async function findFreePort(): Promise<number> {
  const probe = createServer();
  await new Promise<void>((resolve) => probe.listen(0, '127.0.0.1', resolve));
  const { port } = probe.address() as AddressInfo;
  await new Promise((resolve) => probe.close(resolve));
  return port;
}
