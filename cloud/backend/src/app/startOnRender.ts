import { prepareHost, readDatabaseConnection, requireSetting, withLogin, type Environment } from '@ruby/cloud-database';
import { runServer } from './runServer.ts';

/**
 * Start of the TEST server on the free plan of Render, which has no command line and no deployment step.
 * It prepares the database first and then runs the API with the limited login only. See render.yaml.
 */
const environment = await prepare(process.env);
await runServer(environment);

async function prepare(settings: Environment): Promise<Environment> {
  const admin = await readDatabaseConnection(
    { ...settings, ADMIN_DATABASE_URL: checkedAddress(settings) },
    'ADMIN_DATABASE_URL',
  );
  const apiPassword = requireSetting(settings, 'RUBY_API_PASSWORD');
  const done = await prepareHost({
    admin,
    ownerPassword: requireSetting(settings, 'RUBY_OWNER_PASSWORD'),
    apiPassword,
    restaurant: { name: requireSetting(settings, 'RESTAURANT_NAME'), dayEndMinutes: 4 * 60 },
    setupCode: settings['FIRST_SETUP_CODE'] || null,
  });
  console.log(done.length === 0 ? 'The database was ready' : `Prepared: ${done.join(', ')}`);
  return { ...settings, DATABASE_URL: withLogin(admin, 'ruby_api', apiPassword).connectionString };
}

/**
 * Inside Render the database has a short name and a certificate that nobody can check. Its public name has a
 * real certificate, so that one is used (PG-27).
 */
function checkedAddress(settings: Environment): string {
  const url = new URL(requireSetting(settings, 'ADMIN_DATABASE_URL'));
  const domain = settings['DATABASE_DOMAIN'];
  if (domain && !url.hostname.includes('.')) url.hostname = `${url.hostname}.${domain}`;
  return url.href;
}
