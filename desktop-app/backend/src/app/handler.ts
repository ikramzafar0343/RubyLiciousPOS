import { checkPermission, RuleError, type StaffAction } from '@ruby/business-rules';
import type { Staff } from '@ruby/desktop-database';
import type { ActionInput, ActionName, ActionResults } from '../bridge/index.ts';
import type { CounterApp } from './counterApp.ts';

export type Handler<Name extends ActionName> = (
  app: CounterApp,
  input: ActionInput<Name>,
) => ActionResults[Name] | Promise<ActionResults[Name]>;

/** For actions that only a manager may do and that need no second PIN. */
export function requirePermission(app: CounterApp, action: StaffAction): Staff {
  const staff = app.session.requireStaff();
  if (checkPermission(staff.role, action) !== 'allowed') {
    throw new RuleError('staffNotAllowed', 'Only a manager can do this');
  }
  return staff;
}
