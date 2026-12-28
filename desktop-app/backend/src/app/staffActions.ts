import { createHash } from 'node:crypto';
import { RuleError } from '@ruby/business-rules';
import { canonicalJson, type ManagerProof } from '@ruby/contracts';
import { inTransaction, isAlone, readStaffLogins } from '@ruby/desktop-database';
import { logActivity } from '../features/staff/approval.ts';
import {
  applyStaffChange,
  prepareStaffChange,
  sendStaffChange,
  type StaffChangeResult,
  type StaffForm,
} from '../features/staff/staffChanges.ts';
import type { CounterApp } from './counterApp.ts';
import { PinRefused } from './pinRefused.ts';

/**
 * Adds or changes one person. With a cloud, the cloud decides, so this needs the internet. After a lost answer the very
 * same change is sent again, so nobody is added twice.
 */
export async function changeStaff(
  app: CounterApp,
  form: StaffForm,
  manager: ManagerProof | null,
): Promise<StaffChangeResult> {
  if (isAlone(app.database)) return changeStaffHere(app, form, manager);
  const cloud = app.cloudClient();
  if (!cloud) throw new RuleError('noInternet', 'Staff can be changed only with internet');
  const formHash = createHash('sha256').update(canonicalJson(form)).digest('hex');
  const unanswered = app.unansweredStaffChange;
  const change =
    unanswered?.form === formHash ? unanswered.change : await prepareStaffChange(app.database, app.session, form);
  app.unansweredStaffChange = { form: formHash, change };
  const result = await sendStaffChange(app.database, cloud, change, manager, app.closing.signal);
  if (result.kind !== 'unknown') app.unansweredStaffChange = null;
  const staff = app.session.staff();
  if (result.kind === 'saved' && staff) {
    const detail = `${change.staff.name}, ${form.isActive ? form.role : 'removed'}`;
    logActivity(app.database, staff, 'staffChanged', form.staffId, detail, app.now());
  }
  return result;
}

async function changeStaffHere(
  app: CounterApp,
  form: StaffForm,
  manager: ManagerProof | null,
): Promise<StaffChangeResult> {
  if (manager) {
    const check = await app.session.checkManager(manager.staffId, manager.pin);
    if (check.kind !== 'right') throw new PinRefused(check.kind, check.waitSeconds);
  }
  const change = await prepareStaffChange(app.database, app.session, form);
  inTransaction(app.database, () => {
    // Asked again here, because the slow PIN check gives time for another change.
    const isFirst = readStaffLogins(app.database).length === 0;
    if (!isAlone(app.database) || app.isConnecting) throw new RuleError('cloudConnecting', 'Try again in a moment');
    if (!manager && !isFirst) throw new RuleError('staffNotAllowed', 'Only a manager can do this');
    applyStaffChange(app.database, change);
    const { staffId, name, role } = change.staff;
    const actor = isFirst ? { staffId, name, role } : app.session.requireStaff();
    logActivity(
      app.database,
      actor,
      'staffChanged',
      staffId,
      `${name}, ${form.isActive ? role : 'removed'}`,
      app.now(),
    );
  });
  return { kind: 'saved' };
}
