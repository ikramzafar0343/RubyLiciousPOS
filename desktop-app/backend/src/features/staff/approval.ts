import { checkPermission, createUuidV7, RuleError, type StaffAction } from '@ruby/business-rules';
import { insertActivity, insertApproval, type SqliteDatabase, type Staff } from '@ruby/desktop-database';

/** Who does something now. `manager` is set only when a manager just typed a PIN for this one action. */
export interface Actor {
  readonly staff: Staff;
  readonly manager: Staff | null;
}

export interface ActionOnRecord {
  readonly action: StaffAction;
  readonly recordId: string;
  readonly reason: string | null;
  /** A few words for the activity screen, such as an order number. */
  readonly detail: string;
}

/**
 * Checks the one permissions table. When a manager had to approve, the approval is saved here, inside the
 * transaction of the action itself, so it can never be used for a second action (SEC-15).
 */
export function authorise(database: SqliteDatabase, actor: Actor, asked: ActionOnRecord, now: Date): string | null {
  const permission = checkPermission(actor.staff.role, asked.action);
  if (permission === 'allowed') return null;
  if (permission === 'refused') throw new RuleError('staffNotAllowed', 'Only a manager can do this');
  if (actor.manager?.role !== 'manager') throw new RuleError('managerNeeded', 'A manager must approve this');
  const approvalId = createUuidV7(now);
  insertApproval(database, {
    approvalId,
    action: asked.action,
    recordId: asked.recordId,
    askedBy: actor.staff.staffId,
    approvedBy: actor.manager.staffId,
    reason: asked.reason,
    approvedAt: now.toISOString(),
  });
  logActivity(database, actor.manager, 'approved', asked.recordId, asked.detail, now);
  return approvalId;
}

export function logActivity(
  database: SqliteDatabase,
  staff: Staff,
  action: string,
  recordId: string,
  detail: string,
  now: Date,
): void {
  insertActivity(database, {
    activityId: createUuidV7(now),
    action,
    recordId,
    staffId: staff.staffId,
    happenedAt: now.toISOString(),
    detail: detail.slice(0, 200),
  });
}
