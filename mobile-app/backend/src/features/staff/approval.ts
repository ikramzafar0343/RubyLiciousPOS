import { checkPermission, createUuidV7, RuleError, type StaffAction } from '@ruby/business-rules';
import type { Staff, Transaction } from '@ruby/mobile-database';

/** Who does something now. `manager` is set only when a manager just typed a PIN for this one action. */
export interface Actor {
  readonly staff: Staff;
  readonly manager: Staff | null;
}

export interface ActionOnRecord {
  readonly action: StaffAction;
  readonly recordId: string;
  readonly reason: string | null;
  /** A few words for the activity list, such as an order number. */
  readonly detail: string;
}

/**
 * Checks the one permissions table. When a manager had to approve, the approval is saved here, inside the
 * transaction of the action itself, so it can never be used for a second action (SEC-15).
 */
export async function authorise(
  tables: Transaction,
  actor: Actor,
  asked: ActionOnRecord,
  now: Date,
): Promise<string | null> {
  const permission = checkPermission(actor.staff.role, asked.action);
  if (permission === 'allowed') return null;
  if (permission === 'refused') throw new RuleError('staffNotAllowed', 'Only a manager can do this');
  if (actor.manager?.role !== 'manager') throw new RuleError('managerNeeded', 'A manager must approve this');
  const approvalId = createUuidV7(now);
  await tables.add('approvals', {
    approvalId,
    action: asked.action,
    recordId: asked.recordId,
    askedBy: actor.staff.staffId,
    approvedBy: actor.manager.staffId,
    reason: asked.reason,
    approvedAt: now.toISOString(),
  });
  await logActivity(tables, actor.manager, 'approved', asked.recordId, asked.detail, now);
  return approvalId;
}

export const logActivity = (
  tables: Transaction,
  { staffId }: Pick<Staff, 'staffId'>,
  action: string,
  recordId: string,
  detail: string,
  now: Date,
): Promise<void> =>
  tables.add('activity', {
    activityId: createUuidV7(now),
    action,
    recordId,
    staffId,
    happenedAt: now.toISOString(),
    detail: detail.slice(0, 200),
  });
