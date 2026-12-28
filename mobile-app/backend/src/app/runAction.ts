import { RuleError } from '@ruby/business-rules';
import type { ActionAnswer, ActionInputs, ActionName, ActionResults } from '../bridge/index.ts';
import { PinRefused } from './actorOf.ts';
import { handlers } from './handlers.ts';
import type { PhoneApp } from './phoneApp.ts';

/** Runs one request of the screen. It never throws: every failure has a code and plain words. */
export async function runAction<Name extends ActionName>(
  app: PhoneApp,
  name: Name,
  input: ActionInputs[Name],
): Promise<ActionAnswer<ActionResults[Name]>> {
  try {
    return { ok: true, value: await handlers[name](app, input) };
  } catch (error) {
    if (error instanceof PinRefused) return failure(error.code, error.message, error.waitSeconds);
    if (error instanceof RuleError) return failure(error.code, error.message);
    // Only the name of the fault: its text could quote a customer.
    console.error(name, error instanceof Error ? error.name : 'unknown fault');
    return isStorageFull(error)
      ? failure('storageFull', 'Not saved. This phone has no space left. Free some space and try again')
      : failure('localFault', 'Not saved. This did not work and nothing was changed. Please try again');
  }
}

const isStorageFull = (error: unknown): boolean =>
  error instanceof Error && (error.name === 'QuotaExceededError' || /quota|full/i.test(error.message));

function failure(code: string, message: string, waitSeconds = 0): ActionAnswer<never> {
  return { ok: false, code, message, waitSeconds };
}
