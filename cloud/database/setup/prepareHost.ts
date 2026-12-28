import { createHash, createHmac, pbkdf2Sync, randomBytes } from 'node:crypto';
import { readSetupCode } from '@ruby/business-rules';
import { Client, type ClientBase, type ClientConfig } from 'pg';
import { addCounterSetupCode, addRestaurant, type NewRestaurant } from '../addDevice.ts';
import { runMigrations } from '../migrations/runMigrations.ts';

export interface HostPlan {
  /** The login that the host gave with the empty database. It is used only here. */
  readonly admin: ClientConfig;
  readonly ownerPassword: string;
  readonly apiPassword: string;
  readonly restaurant: NewRestaurant;
  /** Typed by the owner in the panel of the host. It works once and for ten minutes after it is first seen. */
  readonly setupCode: string | null;
}

/** Any fixed number works. Two copies of the server that start together then prepare one after the other. */
const prepareLock = 7_829_002;

/**
 * Does on a host without a command line what an administrator does by hand: the two logins, the migrations,
 * the restaurant and a setup code. It can run at every start, because it only adds what is missing.
 */
export async function prepareHost(plan: HostPlan): Promise<string[]> {
  const done: string[] = [];
  await connected(plan.admin, async (admin) => {
    await admin.query('SELECT pg_advisory_lock($1)', [prepareLock]);
    await prepareLogins(admin, plan);
    await connected(asOwner(plan), async (owner) => {
      done.push(...(await runMigrations(owner)).map((name) => `migration ${name}`));
      done.push(...(await addMissing(owner, plan)));
    });
  });
  return done;
}

/** The same database with another login. */
export function withLogin(connection: ClientConfig, user: string, password: string): ClientConfig {
  const url = new URL(connection.connectionString ?? '');
  url.username = user;
  url.password = encodeURIComponent(password);
  return { ...connection, connectionString: url.href };
}

const asOwner = (plan: HostPlan): ClientConfig => withLogin(plan.admin, 'ruby_owner', plan.ownerPassword);

async function prepareLogins(admin: ClientBase, plan: HostPlan): Promise<void> {
  const found = await admin.query<{ rolname: string }>(
    "SELECT rolname FROM pg_roles WHERE rolname IN ('ruby_owner', 'ruby_api')",
  );
  const names = new Set(found.rows.map((row) => row.rolname));
  // The same settings as in createRoles.sql.
  if (!names.has('ruby_owner')) {
    await admin.query('CREATE ROLE ruby_owner LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS');
  }
  if (!names.has('ruby_api')) {
    await admin.query('CREATE ROLE ruby_api LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS NOINHERIT');
  }
  await admin.query(`ALTER ROLE ruby_owner PASSWORD ${admin.escapeLiteral(hideLogin(plan.ownerPassword))}`);
  await admin.query(`ALTER ROLE ruby_api PASSWORD ${admin.escapeLiteral(hideLogin(plan.apiPassword))}`);
  const place = await admin.query<{ name: string }>('SELECT current_database() AS name');
  const database = admin.escapeIdentifier(place.rows[0]?.name ?? '');
  await admin.query(`GRANT CONNECT ON DATABASE ${database} TO ruby_owner, ruby_api`);
  await admin.query('REVOKE CREATE ON SCHEMA public FROM PUBLIC');
  await admin.query('GRANT ALL ON SCHEMA public TO ruby_owner WITH GRANT OPTION');
}

/** The form in which PostgreSQL keeps a password (RFC 5803), so the password itself is in no database log. */
function hideLogin(password: string): string {
  const rounds = 4096;
  const salt = randomBytes(16);
  const salted = pbkdf2Sync(password, salt, rounds, 32, 'sha256');
  const keyFor = (use: string): Buffer => createHmac('sha256', salted).update(use).digest();
  const stored = createHash('sha256').update(keyFor('Client Key')).digest('base64');
  return `SCRAM-SHA-256$${rounds}:${salt.toString('base64')}$${stored}:${keyFor('Server Key').toString('base64')}`;
}

async function addMissing(owner: ClientBase, plan: HostPlan): Promise<string[]> {
  const done: string[] = [];
  const found = await owner.query<{ restaurant_id: string }>('SELECT restaurant_id FROM restaurants LIMIT 1');
  let restaurantId = found.rows[0]?.restaurant_id;
  if (restaurantId === undefined) {
    restaurantId = await addRestaurant(owner, plan.restaurant);
    done.push('restaurant');
  }
  if (plan.setupCode === null) return done;
  const code = readSetupCode(plan.setupCode);
  const known = await owner.query<{ code_hash: Buffer }>('SELECT code_hash FROM device_setup_codes');
  const hash = createHash('sha256').update(code).digest();
  // A code that was ever used or ran out never works again (SEC-02).
  if (known.rows.some((row) => row.code_hash.equals(hash))) return done;
  await addCounterSetupCode(owner, restaurantId, `Counter ${known.rows.length + 1}`, code);
  return [...done, 'setup code'];
}

async function connected(connection: ClientConfig, work: (client: Client) => Promise<void>): Promise<void> {
  const client = new Client(connection);
  await client.connect();
  try {
    await work(client);
  } finally {
    await client.end();
  }
}
