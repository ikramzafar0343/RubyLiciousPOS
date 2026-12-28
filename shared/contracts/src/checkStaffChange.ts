import { maximumStaff, type ChangedStaff, type StaffMember } from './staffApi.ts';

export type StaffChangeProblem = 'staffListFull' | 'pinMissing' | 'lastManager' | 'firstMustBeManager';

const isWorkingManager = (member: StaffMember): boolean =>
  member.role === 'manager' && member.isActive && member.pin !== null;

export const hasManager = (staff: readonly StaffMember[]): boolean => staff.some(isWorkingManager);

/** Checks one added or changed person against the present list. There must always be a manager who can sign in. */
export function findStaffChangeProblem(
  present: readonly StaffMember[],
  changed: ChangedStaff,
): StaffChangeProblem | null {
  const before = present.find((member) => member.staffId === changed.staffId);
  const after: StaffMember = { ...changed, pin: changed.pin ?? before?.pin ?? null };
  if (!before && present.length >= maximumStaff) return 'staffListFull';
  if (after.isActive && after.pin === null) return 'pinMissing';
  // Both hashes are made from one PIN, so the one for phones never comes alone.
  if (changed.phonePin && changed.pin === null) return 'pinMissing';
  // Fewer digits are allowed for a cashier, so a new manager needs a new PIN (SEC-09).
  if (before?.role === 'cashier' && after.role === 'manager' && changed.pin === null) return 'pinMissing';
  // While they were away, another person may have been given the same PIN (SEC-10).
  if (before && !before.isActive && after.isActive && changed.pin === null) return 'pinMissing';
  const others = present.filter((member) => member.staffId !== changed.staffId);
  if (hasManager([...others, after])) return null;
  return hasManager(present) ? 'lastManager' : 'firstMustBeManager';
}

export const staffProblemTitles: Readonly<Record<StaffChangeProblem, string>> = {
  staffListFull: 'The staff list is full',
  pinMissing: 'This person needs a new PIN',
  lastManager: 'There must always be one manager who can sign in',
  firstMustBeManager: 'The first person must be a manager',
};
