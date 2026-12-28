import { checkPermission, type StaffAction, type StaffRole } from '@ruby/business-rules';
import type { EntryKind, EntryPayloads } from '@ruby/contracts';

export interface Authority {
  readonly staffId: string;
  /** Roles as they are in the cloud. A person who left is still known here. */
  readonly roles: ReadonlyMap<string, StaffRole>;
}

type Approval = EntryPayloads['orderChanged']['approval'];

/** Checks again what the device checked before. Returns why a person must look, or null (SEC-15). */
export function checkAuthority(action: StaffAction, approval: Approval, { staffId, roles }: Authority): string | null {
  // A staff member who has since been removed still did this work, so only an unknown one is a problem.
  const role = roles.get(staffId);
  if (role === undefined) return 'staffUnknown';
  const permission = checkPermission(role, action);
  if (permission === 'allowed') return null;
  if (permission === 'refused') return 'staffNotAllowed';
  if (approval === null) return 'approvalMissing';
  return roles.get(approval.approvedBy) === 'manager' ? null : 'approverNotManager';
}

/** The permission behind every kind of entry that always needs the same one. */
export const actionOfKind: Readonly<Record<Exclude<EntryKind, 'orderChanged'>, StaffAction>> = {
  orderCreated: 'createOrder',
  shiftStarted: 'createOrder',
  cashMoved: 'openDrawerWithoutSale',
  shiftClosed: 'createOrder',
  menuItemSaved: 'manageMenu',
  menuPictureAdded: 'manageMenu',
  stockItemSaved: 'changeStock',
  stockMoved: 'changeStock',
};
