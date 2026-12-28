import { readSetupCode, RuleError } from '@ruby/business-rules';
import { read, write } from '@ruby/mobile-database';
import type { PhoneCloud } from '../../cloud/phoneCloud.ts';

export type SetupResult =
  | { readonly kind: 'ready'; readonly restaurantName: string; readonly numberSeries: string }
  | { readonly kind: 'refused' | 'unknown'; readonly code: string; readonly retryAfterSeconds: number };

/**
 * Turns a one-time code into this phone. The login stays in the browser after a lost answer, so the same code
 * can be sent again and gives the same phone.
 */
export async function setUpPhone(
  database: IDBDatabase,
  cloud: PhoneCloud,
  typedCode: string,
  signal: AbortSignal,
): Promise<SetupResult> {
  if (await read(database, (tables) => tables.setting('device'))) {
    throw new RuleError('setupNotPossible', 'This phone is already set up');
  }
  const code = readSetupCode(typedCode);
  let answer = await tryCode(cloud, code, false, signal);
  // The browser may still have the login of an earlier setup of this phone. A new login is tried once.
  if (answer.kind === 'refused' && answer.code === 'setupCodeInvalid') {
    answer = await tryCode(cloud, code, true, signal);
  }
  if (answer.kind !== 'ok') {
    const problem = answer.kind === 'refused' ? answer.code : answer.reason;
    return { kind: answer.kind, code: problem, retryAfterSeconds: answer.retryAfterSeconds };
  }
  const { restaurantName, numberSeries } = answer.body;
  await write(database, (tables) => tables.saveSetting('device', answer.body));
  return { kind: 'ready', restaurantName, numberSeries };
}

async function tryCode(cloud: PhoneCloud, code: string, isNew: boolean, signal: AbortSignal) {
  const login = await cloud.logIn(isNew, signal);
  return login.kind === 'ok' ? cloud.setUp(code, signal) : login;
}
