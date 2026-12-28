import { readDatabaseConnection, requireSetting, type Environment } from '@ruby/cloud-database';
import { readPhoneApp } from './phoneApp.ts';
import { defaultLimits, type ServerSettings } from './buildServer.ts';

export interface StartSettings {
  readonly server: ServerSettings;
  readonly host: string;
  readonly port: number;
}

/** Reads every setting once at start. A missing or wrong one stops the start with a clear message. */
export async function readSettings(environment: Environment): Promise<StartSettings> {
  const proxies = requireSetting(environment, 'TRUSTED_PROXIES');
  const phoneApp = requireSetting(environment, 'PHONE_APP_FOLDER');
  return {
    host: requireSetting(environment, 'HOST'),
    port: readWholeNumber(environment, 'PORT', 65_535),
    server: {
      database: await readDatabaseConnection(environment, 'DATABASE_URL'),
      poolSize: readWholeNumber(environment, 'DATABASE_POOL_SIZE', 50),
      trustedProxies: proxies === 'none' ? false : proxies.split(',').map((address) => address.trim()),
      limits: defaultLimits,
      phoneApp: phoneApp === 'none' ? null : await readPhoneApp(phoneApp),
      logger: {
        level: 'info',
        redact: ['req.headers.authorization', 'req.headers.cookie', 'res.headers["set-cookie"]'],
      },
    },
  };
}

function readWholeNumber(environment: Environment, name: string, maximum: number): number {
  const value = Number(requireSetting(environment, name));
  if (!Number.isInteger(value) || value < 1 || value > maximum) {
    throw new Error(`The setting ${name} must be a whole number from 1 to ${maximum}`);
  }
  return value;
}
