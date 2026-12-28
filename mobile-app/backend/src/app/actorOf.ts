import type { ManagerProof } from '@ruby/contracts';
import type { Actor } from '../features/staff/approval.ts';
import type { PhoneApp } from './phoneApp.ts';

/** A wrong manager PIN, or a person who has to wait after too many of them. */
export class PinRefused extends Error {
  readonly code: string;
  readonly waitSeconds: number;

  constructor(kind: 'pinWrong' | 'locked', waitSeconds: number) {
    super(kind === 'pinWrong' ? 'Wrong PIN. Try again' : 'Too many wrong PINs');
    this.code = kind;
    this.waitSeconds = waitSeconds;
  }
}

/** Checks the manager's PIN again for every action, also when it is only a repeat. */
export async function actorOf(app: PhoneApp, proof: ManagerProof | null): Promise<Actor> {
  const staff = await app.session.requireStaff();
  if (!proof) return { staff, manager: null };
  const check = await app.session.checkManager(proof.staffId, proof.pin);
  if (check.kind !== 'right') throw new PinRefused(check.kind, check.waitSeconds);
  return { staff, manager: check.staff };
}
