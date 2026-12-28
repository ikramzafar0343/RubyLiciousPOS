import { Client } from 'pg';
import { readDatabaseConnection } from './connection.ts';
import { runMigrations } from './migrations/runMigrations.ts';

/** Deployment step: `pnpm cloud:migrate` with MIGRATION_DATABASE_URL set to the ruby_owner login. */
const client = new Client(await readDatabaseConnection(process.env, 'MIGRATION_DATABASE_URL'));
await client.connect();
try {
  const names = await runMigrations(client);
  console.log(names.length === 0 ? 'The database is up to date' : `Migrations run: ${names.join(', ')}`);
} finally {
  await client.end();
}
