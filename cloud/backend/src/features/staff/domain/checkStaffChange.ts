import { maximumStaff, type StaffMember } from '@ruby/contracts';

export type StaffChangeProblem = 'staffListFull' | 'pinMissing' | 'lastManager' | 'firstMustBeManager';

const isWorkingManager = (member: StaffMember): boolean =>
  member.role === 'manager' && member.isActive && member.pin !== null;

export const hasManager = (staff: readonly StaffMember[]): boolean => staff.some(isWorkingManager);

/** Checks one added or changed person against the present list. There must always be a manager who can sign in. */
export function findStaffChangeProblem(
  present: readonly StaffMember[],
  changed: StaffMember,
): StaffChangeProblem | null {
  const before = present.find((member) => member.staffId === changed.staffId);
  const after: StaffMember = { ...changed, pin: changed.pin ?? before?.pin ?? null };
  if (!before && present.length >= maximumStaff) return 'staffListFull';
  if (after.isActive && after.pin === null) return 'pinMissing';
  // Fewer digits are allowed for a cashier, so a new manager needs a new PIN (SEC-09).
  if (before?.role === 'cashier' && after.role === 'manager' && changed.pin === null) return 'pinMissing';
  // While they were away, another person may have been given the same PIN (SEC-10).
  if (before && !before.isActive && after.isActive && changed.pin === null) return 'pinMissing';
  const others = present.filter((member) => member.staffId !== changed.staffId);
  if (hasManager([...others, after])) return null;
  return hasManager(present) ? 'lastManager' : 'firstMustBeManager';
}
