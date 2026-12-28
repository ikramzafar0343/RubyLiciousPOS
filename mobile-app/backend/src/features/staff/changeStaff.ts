import { checkNewPin, checkPermission, RuleError } from '@ruby/business-rules';
import { findStaffChangeProblem, staffProblemTitles, type SavedPin, type StaffMember } from '@ruby/contracts';
import { read, savePerson, write, type StaffRecord, type Transaction } from '@ruby/mobile-database';
import type { StaffForm } from '../../bridge/index.ts';
import { hashNewPin, isPinRight } from '../../security/pinHash.ts';
import { logActivity } from './approval.ts';
import type { StaffSession } from './staffSession.ts';

const maximumName = 60;
const running = new WeakSet<StaffSession>();

/**
 * Adds or changes one person on a phone that works alone, by the same rules as the cloud and the counter. The
 * manager's PIN was checked just before. Only the first manager is added without one.
 */
export async function changeStaffHere(
  database: IDBDatabase,
  session: StaffSession,
  form: StaffForm,
  isApproved: boolean,
  now: Date,
): Promise<void> {
  // One at a time, so questions sent together cannot pass the limit on "in use" answers.
  if (running.has(session)) throw new RuleError('staffChangeRunning', 'Another staff change is being checked');
  running.add(session);
  try {
    const phonePin = await preparePin(database, session, form);
    const hasPeople = await read(database, async (tables) => !(await isEmpty(tables)));
    const actor = hasPeople ? await session.requireStaff() : form;
    await write(database, async (tables) => {
      const isFirst = await requireRight(tables, isApproved);
      if (!isFirst && checkPermission(actor.role, 'manageStaff') !== 'allowed') throw notAllowed();
      await savePrepared(tables, form, phonePin);
      const detail = `${form.name.trim()}, ${form.isActive ? form.role : 'removed'}`;
      await logActivity(tables, actor, 'staffChanged', form.staffId, detail, now);
    });
  } finally {
    running.delete(session);
  }
}

const isEmpty = async (tables: Transaction): Promise<boolean> => (await tables.all('staff', 1)).length === 0;
const notAllowed = (): RuleError => new RuleError('staffNotAllowed', 'Only a manager can do this');

/** Asked inside the saving itself, because the slow PIN check gives time for another change. */
async function requireRight(tables: Transaction, isApproved: boolean): Promise<boolean> {
  const device = await tables.setting('device');
  if (!device?.isAlone) throw new RuleError('cloudConnected', 'Change staff in the counter app, in Settings');
  const isFirst = await isEmpty(tables);
  if (!isFirst && !isApproved) throw new RuleError('managerNeeded', 'A manager must approve this');
  return isFirst;
}

/** Checks a new PIN and makes its slow hash. The PIN itself is stored nowhere. */
async function preparePin(database: IDBDatabase, session: StaffSession, form: StaffForm): Promise<SavedPin | null> {
  const { staffId, newPin } = form;
  const people = await read(database, (tables) => tables.all('staff'));
  // Nobody learns anything about the PINs of other people without signing in as a manager first.
  if (people.length > 0 && checkPermission((await session.requireStaff()).role, 'manageStaff') !== 'allowed') {
    throw notAllowed();
  }
  if (newPin === null) return null;
  checkNewPin(newPin, form.role);
  for (const person of people) {
    if (person.staffId === staffId || !person.isActive || !person.phonePin) continue;
    if (!(await isPinRight(newPin, person.phonePin))) continue;
    await session.countPinInUse();
    throw new RuleError('pinInUse', 'Choose a different PIN');
  }
  return hashNewPin(newPin);
}

const toMember = ({ staffId, name, role, isActive, phonePin }: StaffRecord): StaffMember => ({
  ...{ staffId, name, role, isActive },
  pin: phonePin,
});

async function savePrepared(tables: Transaction, form: StaffForm, phonePin: SavedPin | null): Promise<void> {
  const { staffId, role, isActive } = form;
  const name = form.name.trim();
  if (name === '' || name.length > maximumName) throw new RuleError('nameInvalid', 'Type a name of 1 to 60 letters');
  const present = await tables.all('staff');
  const before = present.find((person) => person.staffId === staffId);
  // The two roles have PINs of different lengths, so a new role needs a new PIN as well.
  if (isActive && phonePin === null && before?.role !== role) {
    throw new RuleError('pinMissing', staffProblemTitles.pinMissing);
  }
  const problem = findStaffChangeProblem(present.map(toMember), { staffId, name, role, isActive, pin: phonePin });
  if (problem) throw new RuleError(problem, staffProblemTitles[problem]);
  await savePerson(tables, { staffId, name, role, isActive, phonePin: phonePin ?? before?.phonePin ?? null });
}
