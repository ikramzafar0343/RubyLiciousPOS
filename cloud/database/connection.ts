import { readFile } from 'node:fs/promises';
import type { ClientConfig } from 'pg';

export type Environment = Readonly<Record<string, string | undefined>>;

export function requireSetting(environment: Environment, name: string): string {
  const value = environment[name];
  if (!value) throw new Error(`The setting ${name} is missing`);
  return value;
}

/**
 * Connects with TLS and a checked certificate. DATABASE_CA_FILE is needed only when the host uses its own
 * certificate authority. DATABASE_TLS=off is accepted only for a database on the same computer.
 */
export async function readDatabaseConnection(environment: Environment, urlSetting: string): Promise<ClientConfig> {
  const url = new URL(requireSetting(environment, urlSetting));
  if (url.search !== '') throw new Error(`${urlSetting} must not contain extra options after the database name`);
  const connectionString = url.href;

  const tls = environment['DATABASE_TLS'] ?? 'on';
  if (tls === 'off') {
    if (!['127.0.0.1', '[::1]', 'localhost'].includes(url.hostname)) {
      throw new Error('DATABASE_TLS=off is allowed only for a database on this computer');
    }
    return { connectionString, ssl: false };
  }
  if (tls !== 'on') throw new Error('DATABASE_TLS must be on or off');
  const caFile = environment['DATABASE_CA_FILE'];
  const ca = caFile ? { ca: await readFile(caFile, 'utf8') } : {};
  return { connectionString, ssl: { rejectUnauthorized: true, ...ca } };
}
