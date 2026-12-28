import type { StaffRole } from '@ruby/business-rules';
import type { ChangesResponse, PhoneStaffList, PhoneStaffMember } from '@ruby/contracts';
import type { StaffRecord } from '../connection/records.ts';
import type { Transaction } from '../connection/transaction.ts';
import { changeSync } from './settings.ts';

export interface Staff {
  readonly staffId: string;
  readonly name: string;
  readonly role: StaffRole;
}

export async function findActiveStaff(tables: Transaction, staffId: string): Promise<Staff | undefined> {
  const person = await tables.get('staff', staffId);
  return person?.isActive ? { staffId, name: person.name, role: person.role } : undefined;
}

/** Everyone who works here now, by name. People without a PIN for phones are in the list too. */
export async function readActiveStaff(tables: Transaction): Promise<StaffRecord[]> {
  const people = (await tables.all('staff')).filter(({ isActive }) => isActive);
  return people.toSorted((left, right) => left.name.localeCompare(right.name));
}

export async function saveWrongPins(
  tables: Transaction,
  staffId: string,
  wrongPins: number,
  lockedUntil: string | null,
): Promise<void> {
  const person = await tables.get('staff', staffId);
  if (person) await tables.put('staff', { ...person, wrongPins, lockedUntil });
}

/** People who are only named in a downloaded record. The staff list decides who may use this phone. */
export async function addPeople(tables: Transaction, people: ChangesResponse['people']): Promise<void> {
  for (const person of people) {
    if (await tables.get('staff', person.staffId)) continue;
    await tables.put('staff', { ...person, isActive: false, phonePin: null, wrongPins: 0, lockedUntil: null });
  }
}

/** One person of a phone that works alone. A new PIN ends the waits of the old one. */
export async function savePerson(tables: Transaction, person: PhoneStaffMember): Promise<void> {
  const saved = await tables.get('staff', person.staffId);
  const isSamePin = saved?.phonePin?.hash === person.phonePin?.hash;
  const waits = isSamePin && saved ? { wrongPins: saved.wrongPins, lockedUntil: saved.lockedUntil } : noWaits;
  await tables.put('staff', { ...person, ...waits });
}
const noWaits = { wrongPins: 0, lockedUntil: null };

/**
 * Makes this phone's list the same as the cloud's. Nobody is erased, because old orders name them. Waits
 * caused by wrong PINs stay unless the PIN itself is new.
 */
export async function applyStaffList(tables: Transaction, list: PhoneStaffList): Promise<void> {
  const listed = new Set(list.staff.map(({ staffId }) => staffId));
  for (const person of await tables.all('staff')) {
    if (person.isActive && !listed.has(person.staffId)) await tables.put('staff', { ...person, isActive: false });
  }
  for (const person of list.staff) {
    const saved = await tables.get('staff', person.staffId);
    const isSamePin = saved?.phonePin?.hash === person.phonePin?.hash;
    const wrongPins = isSamePin ? (saved?.wrongPins ?? 0) : 0;
    await tables.put('staff', { ...person, wrongPins, lockedUntil: isSamePin ? (saved?.lockedUntil ?? null) : null });
  }
  await changeSync(tables, { staffVersion: list.staffVersion });
}
