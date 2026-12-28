import { createHash } from 'node:crypto';
import { RuleError } from '@ruby/business-rules';
import { canonicalJson, type ManagerProof } from '@ruby/contracts';
import { logActivity } from '../features/staff/approval.ts';
import {
  prepareStaffChange,
  sendStaffChange,
  type StaffChangeResult,
  type StaffForm,
} from '../features/staff/staffChanges.ts';
import type { CounterApp } from './counterApp.ts';

/**
 * Adds or changes one person. The cloud decides, so this needs the internet. After a lost answer the very
 * same change is sent again, so nobody is added twice.
 */
export async function changeStaff(
  app: CounterApp,
  form: StaffForm,
  manager: ManagerProof | null,
): Promise<StaffChangeResult> {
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
