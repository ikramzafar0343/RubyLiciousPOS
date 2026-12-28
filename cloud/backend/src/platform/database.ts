import { randomInt } from 'node:crypto';
import { setTimeout as wait } from 'node:timers/promises';
import { DatabaseError, Pool, type ClientConfig, type PoolClient } from 'pg';

/** docs/rules/05: short limits that the database server enforces. */
const databaseLimits = [
  '-c statement_timeout=1000',
  '-c lock_timeout=250',
  '-c transaction_timeout=2000',
  '-c idle_in_transaction_session_timeout=2000',
].join(' ');
/** For when the server cannot be reached at all, so its own limits cannot help. Longer than they are. */
const answerLimitMs = 1_500;
const maximumRetries = 2;

export function createPool(connection: ClientConfig, size: number, onIdleError: (error: Error) => void): Pool {
  const pool = new Pool({
    ...connection,
    max: size,
    connectionTimeoutMillis: 250,
    query_timeout: answerLimitMs,
    keepAlive: true,
    idleTimeoutMillis: 30_000,
    options: databaseLimits,
    application_name: 'ruby-api',
  });
  pool.on('error', onIdleError);
  return pool;
}

/**
 * Runs `work` in one transaction that can see only this restaurant. Everything is saved or nothing is.
 * Deadlocks and serialization failures run the whole transaction again, at most twice.
 */
export async function inRestaurant<Result>(
  pool: Pool,
  restaurantId: string,
  work: (client: PoolClient) => Promise<Result>,
): Promise<Result> {
  for (let retry = 0; ; retry += 1) {
    try {
      return await runOnce(pool, restaurantId, work);
    } catch (error) {
      if (retry === maximumRetries || !hasCode(error, ['40001', '40P01'])) throw error;
      await wait(randomInt(10, 50 * (retry + 1)));
    }
  }
}

async function runOnce<Result>(
  pool: Pool,
  restaurantId: string,
  work: (client: PoolClient) => Promise<Result>,
): Promise<Result> {
  const client = await pool.connect();
  let failure: unknown;
  // Without a listener, a connection that breaks between two queries would stop the whole service.
  const onBroken = (error: Error): void => {
    failure = error;
  };
  client.on('error', onBroken);
  try {
    await client.query('BEGIN');
    await client.query("SELECT set_config('app.restaurant_id', $1, true)", [restaurantId]);
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    failure ??= await rollBack(client);
    throw error;
  } finally {
    client.off('error', onBroken);
    // A connection in an unknown state is closed, never given to the next request.
    client.release(failure !== undefined);
  }
}

async function rollBack(client: PoolClient): Promise<unknown> {
  try {
    await client.query('ROLLBACK');
    return undefined;
  } catch (error) {
    return error;
  }
}

export function hasCode(error: unknown, codes: readonly string[]): error is DatabaseError {
  return error instanceof DatabaseError && error.code !== undefined && codes.includes(error.code);
}

/** The data itself was refused (a broken rule or an impossible value). Trying again cannot help. */
export function isDataRefused(error: unknown): error is DatabaseError {
  return error instanceof DatabaseError && /^2[23]/.test(error.code ?? '');
}

/** pg returns bigint as text. Every bigint is converted here and nowhere else. */
export function toSafeNumber(value: string): number {
  const number = Number(value);
  if (!Number.isSafeInteger(number)) throw new Error('A database number is too large to use safely');
  return number;
}

/**
 * Lets staff and device changes of one restaurant happen one at a time. Take this lock
 * after a device row, as sync does, and before staff rows, so two changes never wait for each other.
 */
export async function lockRestaurant(client: PoolClient, restaurantId: string): Promise<void> {
  await client.query('SELECT 1 FROM restaurants WHERE restaurant_id = $1 FOR NO KEY UPDATE', [restaurantId]);
}
