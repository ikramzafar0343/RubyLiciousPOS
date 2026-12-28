import { createHash, randomBytes } from 'node:crypto';
import { createUuidV7, type StaffRole } from '@ruby/business-rules';
import { Client, Pool, type ClientConfig, type QueryResultRow } from 'pg';
import { requireSetting } from '../connection.ts';
import { runMigrations } from '../migrations/runMigrations.ts';

export interface TestDevice {
  readonly restaurantId: string;
  readonly deviceId: string;
  readonly numberSeries: string;
  /** The device login, as the device would keep it. */
  readonly credential: string;
}

/** A new, empty, fully migrated database on the test server. Used only by tests. */
export class TestDatabase {
  readonly name: string;
  readonly owner: Pool;

  private constructor(name: string) {
    this.name = name;
    this.owner = new Pool({ ...connectionFor('ruby_owner', name), max: 4 });
  }

  static async create({ migrate = true } = {}): Promise<TestDatabase> {
    const name = `test_${randomBytes(8).toString('hex')}`;
    await asAdmin(`CREATE DATABASE ${name} OWNER ruby_owner`);
    const database = new TestDatabase(name);
    if (migrate) await database.migrate();
    return database;
  }

  async migrate(): Promise<string[]> {
    const client = new Client(connectionFor('ruby_owner', this.name));
    await client.connect();
    try {
      return await runMigrations(client);
    } finally {
      await client.end();
    }
  }

  /** The limited login that the real API uses. */
  apiConnection(): ClientConfig {
    return connectionFor('ruby_api', this.name);
  }

  /** The login that runs migrations and the setup command. */
  ownerConnection(): ClientConfig {
    return connectionFor('ruby_owner', this.name);
  }

  async rows<Row extends QueryResultRow>(sql: string, values: unknown[] = []): Promise<Row[]> {
    return (await this.owner.query<Row>(sql, values)).rows;
  }

  async count(table: string): Promise<number> {
    const [row] = await this.rows<{ total: number }>(`SELECT count(*)::integer AS total FROM ${table}`);
    return row?.total ?? 0;
  }

  async addRestaurant(): Promise<string> {
    const restaurantId = createUuidV7(new Date());
    await this.rows(
      "INSERT INTO restaurants (restaurant_id, name, day_end_minutes) VALUES ($1, 'Test restaurant', 240)",
      [restaurantId],
    );
    return restaurantId;
  }

  async addStaff(restaurantId: string, staffId: string, role: StaffRole = 'cashier'): Promise<void> {
    await this.rows(
      'INSERT INTO staff (restaurant_id, staff_id, name, role, is_active) VALUES ($1, $2, $3, $4, true)',
      [restaurantId, staffId, `Test ${role}`, role],
    );
  }

  async addDevice(restaurantId: string, numberSeries: string): Promise<TestDevice> {
    const deviceId = createUuidV7(new Date());
    const credential = randomBytes(32).toString('base64url');
    await this.rows(
      `INSERT INTO devices (restaurant_id, device_id, name, number_series, credential_hash, status)
       VALUES ($1, $2, 'Test device', $3, $4, 'active')`,
      [restaurantId, deviceId, numberSeries, createHash('sha256').update(credential).digest()],
    );
    return { restaurantId, deviceId, numberSeries, credential };
  }

  /** Breaks every open API connection, as a database restart would. */
  async cutApiConnections(): Promise<number> {
    const result = await asAdmin(
      `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${this.name}' AND usename = 'ruby_api'`,
    );
    return result.length;
  }

  async drop(): Promise<void> {
    await this.owner.end();
    await asAdmin(`DROP DATABASE ${this.name} WITH (FORCE)`);
  }
}

function connectionFor(user: string, database: string): ClientConfig {
  return {
    host: '127.0.0.1',
    port: Number(requireSetting(process.env, 'TEST_POSTGRES_PORT')),
    password: requireSetting(process.env, 'TEST_POSTGRES_PASSWORD'),
    user,
    database,
    ssl: false,
  };
}

async function asAdmin(sql: string): Promise<unknown[]> {
  const client = new Client(connectionFor('postgres', 'postgres'));
  await client.connect();
  try {
    return (await client.query<Record<string, unknown>>(sql)).rows;
  } finally {
    await client.end();
  }
}
