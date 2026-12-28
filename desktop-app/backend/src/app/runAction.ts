import { RuleError } from '@ruby/business-rules';
import { maximumPictureBytes } from '@ruby/contracts';
import { DatabaseError } from '@ruby/desktop-database';
import { Ajv, type ValidateFunction } from 'ajv';
import type { ActionAnswer, ActionInput, ActionName, ActionResults } from '../bridge/index.ts';
import { actionNames } from '../bridge/actionNames.ts';
import { actionInputs } from '../bridge/schemas.ts';
import { handlers } from './actions.ts';
import type { CounterApp } from './counterApp.ts';
import { PinRefused } from './pinRefused.ts';

const ajv = new Ajv({ allowUnionTypes: true });
const validators = new Map<ActionName, ValidateFunction>(
  actionNames.map((name) => [name, ajv.compile(actionInputs[name])]),
);
const maximumCartBytes = 200_000;

/** Runs one request of the screen. It never throws: every failure has a code and plain words. */
export async function runAction<Name extends ActionName>(
  app: CounterApp,
  name: Name,
  input: unknown,
  reportFault: (name: ActionName, error: unknown) => void,
): Promise<ActionAnswer<ActionResults[Name]>> {
  if (!isInput(name, input)) return failure('inputInvalid', 'Some details are not valid. Please check them');
  if (app.closing.signal.aborted) return failure('closing', 'The app is closing');
  try {
    return { ok: true, value: await handlers[name](app, input) };
  } catch (error) {
    if (error instanceof PinRefused) return failure(error.code, error.message, error.waitSeconds);
    if (error instanceof RuleError || error instanceof DatabaseError) return failure(error.code, error.message);
    reportFault(name, error);
    const isDiskFull = error instanceof Error && 'code' in error && error.code === 'SQLITE_FULL';
    return isDiskFull
      ? failure('diskFull', 'This PC has no space left. Nothing was saved. Free some space and try again')
      : failure('localFault', 'This did not work and nothing was changed. Please try again');
  }
}

function failure(code: string, message: string, waitSeconds = 0): ActionAnswer<never> {
  return { ok: false, code, message, waitSeconds };
}

function isInput<Name extends ActionName>(name: Name, input: unknown): input is ActionInput<Name> {
  if (validators.get(name)?.(input) !== true) return false;
  if (name === 'savePicture') {
    const { image } = input as ActionInput<'savePicture'>;
    return image instanceof Uint8Array && image.length <= maximumPictureBytes;
  }
  if (name === 'saveCart') {
    const text = JSON.stringify((input as ActionInput<'saveCart'>).cart) as string | undefined;
    return text !== undefined && text.length <= maximumCartBytes;
  }
  return true;
}
