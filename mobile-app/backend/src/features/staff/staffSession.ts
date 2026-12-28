import { pinLockSeconds, RuleError } from '@ruby/business-rules';
import type { SavedPin } from '@ruby/contracts';
import { findActiveStaff, read, saveWrongPins, write, type Staff, type Transaction } from '@ruby/mobile-database';
import { isPinRight } from '../../security/pinHash.ts';
import { logActivity } from './approval.ts';

export type SignInResult =
  | { readonly kind: 'signedIn'; readonly staff: Staff }
  | { readonly kind: 'pinWrong' | 'locked'; readonly waitSeconds: number };

type PinCheck =
  | { readonly kind: 'right'; readonly staff: Staff }
  | { readonly kind: 'pinWrong' | 'locked'; readonly waitSeconds: number };

interface Attempt {
  readonly pin: SavedPin;
  readonly wrongPins: number;
  readonly waitSeconds: number;
}

const idleLimitMs = 5 * 60_000;
/** The answer "in use" says something about the PIN of another person, so it is not given without end (SEC-10). */
const maximumPinsInUse = 5;

/**
 * Who is using this phone now. It works without internet and starts empty whenever the app is opened. Every
 * action asks `requireStaff`, so a hidden button is never the only protection.
 */
export class StaffSession {
  private readonly database: IDBDatabase;
  private readonly now: () => Date;
  private current: { readonly staffId: string; lastUsedMs: number; pinsInUse: number } | null = null;

  constructor(database: IDBDatabase, now: () => Date) {
    this.database = database;
    this.now = now;
  }

  async signIn(staffId: string, pin: string): Promise<SignInResult> {
    const check = await this.checkPin(staffId, pin, 'staffSignedIn');
    if (check.kind !== 'right') return check;
    this.current = { staffId, lastUsedMs: this.now().getTime(), pinsInUse: 0 };
    return { kind: 'signedIn', staff: check.staff };
  }

  /** Checks a manager's PIN for one action. The person who holds the phone stays signed in. */
  async checkManager(managerId: string, pin: string): Promise<PinCheck> {
    await this.requireStaff();
    const person = await read(this.database, (tables) => findActiveStaff(tables, managerId));
    if (person?.role !== 'manager') throw new RuleError('managerNeeded', 'A manager must approve this');
    const check = await this.checkPin(managerId, pin, null);
    // The screen may have locked, or the role may have changed, while the PIN was being checked.
    await this.requireStaff();
    if (check.kind === 'right' && check.staff.role !== 'manager') {
      throw new RuleError('managerNeeded', 'A manager must approve this');
    }
    return check;
  }

  private async checkPin(staffId: string, pin: string, loggedAs: string | null): Promise<PinCheck> {
    const attempt = await write(this.database, (tables) => this.countAttempt(tables, staffId));
    if (attempt.waitSeconds > 0) return { kind: 'locked', waitSeconds: attempt.waitSeconds };
    const isRight = await isPinRight(pin, attempt.pin);
    const lockSeconds = pinLockSeconds(attempt.wrongPins + 1);
    const staff = await write(this.database, async (tables) => {
      if (!isRight) {
        await this.log(tables, staffId, lockSeconds > 0 ? 'pinLocked' : 'pinWrong');
        return null;
      }
      // The person or the PIN may have been changed by a sync while the PIN was being checked.
      const person = await tables.get('staff', staffId);
      if (!person?.isActive || person.phonePin?.hash !== attempt.pin.hash) return null;
      await saveWrongPins(tables, staffId, 0, null);
      if (loggedAs !== null) await this.log(tables, staffId, loggedAs);
      return { staffId, name: person.name, role: person.role };
    });
    return staff ? { kind: 'right', staff } : { kind: 'pinWrong', waitSeconds: isRight ? 0 : lockSeconds };
  }

  /** Call when the person touches the screen or a key. It cannot open a locked screen. */
  async touch(): Promise<void> {
    if (await this.lockIfIdle()) return;
    if (this.current) this.current.lastUsedMs = this.now().getTime();
  }

  /** The signed-in person, or null when the PIN screen must be shown. The cart is kept. */
  async staff(): Promise<Staff | null> {
    if (await this.lockIfIdle()) return null;
    const { current } = this;
    if (!current) return null;
    const staff = await read(this.database, (tables) => findActiveStaff(tables, current.staffId));
    // Somebody may have locked the screen or signed in while the list was read.
    if (this.current !== current) return null;
    if (!staff) this.current = null;
    return staff ?? null;
  }

  async requireStaff(): Promise<Staff> {
    const staff = await this.staff();
    if (!staff) throw new RuleError('notSignedIn', 'Enter your PIN first');
    await this.touch();
    return staff;
  }

  /** A manager chose a new PIN that somebody already has. */
  async countPinInUse(): Promise<void> {
    const { current } = this;
    if (!current) return;
    await write(this.database, (tables) => this.log(tables, current.staffId, 'pinInUse'));
    current.pinsInUse += 1;
    if (current.pinsInUse >= maximumPinsInUse) await this.end('screenLocked');
  }

  signOut(): Promise<void> {
    return this.end('staffSignedOut');
  }

  private async lockIfIdle(): Promise<boolean> {
    if (!this.current) return false;
    // A clock that was moved in either direction also locks.
    if (Math.abs(this.now().getTime() - this.current.lastUsedMs) < idleLimitMs) return false;
    await this.end('screenLocked');
    return true;
  }

  private async end(action: string): Promise<void> {
    if (!this.current) return;
    const { staffId } = this.current;
    this.current = null;
    await write(this.database, (tables) => this.log(tables, staffId, action));
  }

  /** Counts the attempt as wrong before the slow check, so closing the app cannot avoid the count. */
  private async countAttempt(tables: Transaction, staffId: string): Promise<Attempt> {
    const person = await tables.get('staff', staffId);
    if (!person?.isActive || !person.phonePin) {
      throw new RuleError('staffNotAllowed', 'This person cannot sign in on phones yet');
    }
    const { phonePin: pin, wrongPins, lockedUntil } = person;
    const fullWait = pinLockSeconds(wrongPins);
    const left = lockedUntil === null ? 0 : Math.ceil((Date.parse(lockedUntil) - this.now().getTime()) / 1_000);
    if (left > fullWait) {
      // The clock was moved back. Start the wait again, so nobody is locked out for a day.
      await saveWrongPins(tables, staffId, wrongPins, this.timeAfter(fullWait));
      return { pin, wrongPins, waitSeconds: fullWait };
    }
    if (left > 0) return { pin, wrongPins, waitSeconds: left };
    const lockSeconds = pinLockSeconds(wrongPins + 1);
    await saveWrongPins(tables, staffId, wrongPins + 1, lockSeconds > 0 ? this.timeAfter(lockSeconds) : null);
    return { pin, wrongPins, waitSeconds: 0 };
  }

  private timeAfter(seconds: number): string {
    return new Date(this.now().getTime() + seconds * 1_000).toISOString();
  }

  private log(tables: Transaction, staffId: string, action: string): Promise<void> {
    return logActivity(tables, { staffId }, action, staffId, '', this.now());
  }
}
