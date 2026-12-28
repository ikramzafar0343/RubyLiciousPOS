import { checkNewPin, checkPermission, createUuidV7, RuleError, type StaffRole } from '@ruby/business-rules';
import {
  findStaffChangeProblem,
  staffProblemTitles,
  type ManagerProof,
  type StaffChangeRequest,
} from '@ruby/contracts';
import {
  applyStaffList,
  findActiveStaff,
  readStaffLogins,
  readStaffMembers,
  readStaffVersion,
  saveStaffHere,
  type SqliteDatabase,
} from '@ruby/desktop-database';
import type { CloudClient } from '../../cloud/cloudClient.ts';
import { hashPhonePin, hashPin, isPinRight } from '../../security/pinHash.ts';
import type { StaffSession } from './staffSession.ts';

export interface StaffForm {
  readonly staffId: string;
  readonly name: string;
  readonly role: StaffRole;
  readonly isActive: boolean;
  /** Null keeps the present PIN. */
  readonly newPin: string | null;
}

/** Everything to send except the manager's PIN. Keep it and send the same one again after a lost answer. */
export type PreparedStaffChange = Omit<StaffChangeRequest, 'manager'>;

/**
 * Checks the new PIN and replaces it with a slow hash. The PIN itself never leaves this PC. Only a signed-in
 * manager may ask, because the answer "in use" tells something about the other PINs. The list is empty only
 * before the first manager is added.
 */
export async function prepareStaffChange(
  database: SqliteDatabase,
  session: StaffSession,
  form: StaffForm,
): Promise<PreparedStaffChange> {
  // One at a time, so questions sent together cannot pass the limit on "in use" answers.
  if (running.has(session)) throw new RuleError('staffChangeRunning', 'Another staff change is being checked');
  running.add(session);
  try {
    return await checkAndHash(database, session, form);
  } finally {
    running.delete(session);
  }
}

const running = new WeakSet<StaffSession>();

async function checkAndHash(
  database: SqliteDatabase,
  session: StaffSession,
  form: StaffForm,
): Promise<PreparedStaffChange> {
  const { newPin, ...member } = form;
  const logins = readStaffLogins(database);
  if (logins.length > 0 && checkPermission(session.requireStaff().role, 'manageStaff') !== 'allowed') {
    throw new RuleError('staffNotAllowed', 'Only a manager can do this');
  }
  // The two roles have PINs of different lengths, so a new role needs a new PIN as well.
  if (newPin === null && form.isActive && findActiveStaff(database, form.staffId)?.role !== form.role) {
    throw new RuleError('pinMissing', 'This person needs a new PIN');
  }
  const baseVersion = readStaffVersion(database);
  if (newPin !== null) {
    checkNewPin(newPin, form.role);
    for (const login of logins) {
      if (login.staffId === form.staffId || !(await isPinRight(newPin, login.pin))) continue;
      session.countPinInUse();
      throw new RuleError('pinInUse', 'Choose a different PIN');
    }
  }
  return {
    mutationId: createUuidV7(new Date()),
    baseVersion,
    staff: {
      ...member,
      name: form.name.trim(),
      pin: newPin === null ? null : await hashPin(newPin),
      ...(newPin === null ? {} : { phonePin: await hashPhonePin(newPin) }),
    },
  };
}

export type StaffChangeResult =
  | { readonly kind: 'saved' }
  | { readonly kind: 'refused' | 'unknown'; readonly code: string; readonly retryAfterSeconds: number };

/** On a PC without a cloud this PC decides, by the same rules. Call it inside a transaction. */
export function applyStaffChange(database: SqliteDatabase, { staff }: PreparedStaffChange): void {
  const problem = findStaffChangeProblem(readStaffMembers(database), staff);
  if (problem) throw new RuleError(problem, staffProblemTitles[problem]);
  saveStaffHere(database, staff);
}

/** With a cloud, staff changes need the internet, because the cloud decides. `manager` is null only for the first manager. */
export async function sendStaffChange(
  database: SqliteDatabase,
  cloud: CloudClient,
  change: PreparedStaffChange,
  manager: ManagerProof | null,
  signal: AbortSignal,
): Promise<StaffChangeResult> {
  const answer = await cloud.changeStaff({ ...change, manager }, signal);
  if (answer.kind === 'ok') {
    // If this download fails, the next sync sees the new version and downloads the list.
    const list = await cloud.readStaff(signal);
    if (list.kind === 'ok') applyStaffList(database, list.body);
    return { kind: 'saved' };
  }
  const code = answer.kind === 'refused' ? answer.code : answer.reason;
  return { kind: answer.kind, code, retryAfterSeconds: answer.retryAfterSeconds };
}
