import { formatSetupCode, isUuid, setupCodeMinutes } from '@ruby/business-rules';
import { Client } from 'pg';
import { addRestaurant, addSetupCode, blockDevice } from './addDevice.ts';
import { readDatabaseConnection } from './connection.ts';

/**
 * Run on the server with MIGRATION_DATABASE_URL set to the ruby_owner login:
 *   pnpm cloud:setup restaurant "Restaurant name" 04:00     adds a restaurant whose day ends at 4 am
 *   pnpm cloud:setup counter <restaurant ID> "Counter 1"    makes a code for one more counter
 *   pnpm cloud:setup phone <restaurant ID> "Phone 1"        makes a code for one more phone
 *   pnpm cloud:setup block <restaurant ID> D2               blocks a lost or stolen device for ever
 */
const usage =
  'Use: restaurant "Name" 04:00, or: counter <restaurant ID> "Counter name", ' +
  'or: phone <restaurant ID> "Phone name", or: block <restaurant ID> D2';
const [command, first, second] = process.argv.slice(2);
if (!first || !second) throw new Error(usage);

const client = new Client(await readDatabaseConnection(process.env, 'MIGRATION_DATABASE_URL'));
await client.connect();
try {
  await client.query('BEGIN');
  const message = await run(first, second);
  await client.query('COMMIT');
  console.log(message);
} finally {
  await client.end();
}

async function run(target: string, detail: string): Promise<string> {
  if (command === 'restaurant') {
    const restaurantId = await addRestaurant(client, { name: target, dayEndMinutes: readDayEnd(detail) });
    return `Restaurant ID: ${restaurantId}\n${await showCode(restaurantId, 'counter', 'Counter 1')}`;
  }
  if (!isUuid(target)) throw new Error(`This is not a restaurant ID. ${usage}`);
  if (command === 'counter' || command === 'phone') return showCode(target, command, detail);
  if (command !== 'block') throw new Error(usage);
  if (!(await blockDevice(client, target, detail))) throw new Error(`Device ${detail} was not found`);
  return `Device ${detail} is blocked and can never be used again`;
}

async function showCode(restaurantId: string, kind: 'counter' | 'phone', deviceName: string): Promise<string> {
  const code = await addSetupCode(client, restaurantId, kind, deviceName);
  return `Setup code for the ${kind}: ${formatSetupCode(code)} (works once, for ${setupCodeMinutes} minutes)`;
}

function readDayEnd(text: string): number {
  const [, hours, minutes] = /^(0[0-9]|1[01]):([0-5][0-9])$/.exec(text) ?? [];
  if (!hours || !minutes) throw new Error('The day end must be a time from 00:00 to 11:59');
  return Number(hours) * 60 + Number(minutes);
}
