import { createUuidV7, pinLockSeconds, RuleError } from '@ruby/business-rules';
import {
  findActiveStaff,
  insertActivity,
  inTransaction,
  readStaffLogins,
  saveWrongPins,
  type SqliteDatabase,
  type Staff,
  type StaffLogin,
} from '@ruby/desktop-database';
import { isPinRight } from '../../security/pinHash.ts';

export type SignInResult =
  | { readonly kind: 'signedIn'; readonly staff: Staff }
  | { readonly kind: 'pinWrong' | 'locked'; readonly waitSeconds: number };

type PinCheck =
  | { readonly kind: 'right'; readonly staff: Staff }
  | { readonly kind: 'pinWrong' | 'locked'; readonly waitSeconds: number };

type SessionAction = 'staffSignedIn' | 'staffSignedOut' | 'screenLocked' | 'pinWrong' | 'pinLocked' | 'pinInUse';

/** After this many "already in use" answers the screen locks, so PINs cannot be found by trying them. */
const maximumPinsInUse = 5;
const idleLimitMs = 5 * 60_000;

/**
 * Who is using this PC now. It works without internet and starts empty after every restart. Every action
 * asks `requireStaff`, so a hidden button is never the only protection.
 */
export class StaffSession {
  private readonly database: SqliteDatabase;
  private readonly now: () => Date;
  private current: { readonly staffId: string; lastUsedMs: number; pinsInUse: number } | null = null;

  constructor(database: SqliteDatabase, now: () => Date = () => new Date()) {
    this.database = database;
    this.now = now;
  }

  async signIn(staffId: string, pin: string): Promise<SignInResult> {
    const check = await this.checkPin(staffId, pin, () => this.log(staffId, 'staffSignedIn'));
    if (check.kind !== 'right') return check;
    this.current = { staffId, lastUsedMs: this.now().getTime(), pinsInUse: 0 };
    return { kind: 'signedIn', staff: check.staff };
  }

  /** Checks a manager's PIN for one action. The person at the counter stays signed in. */
  async checkManager(managerId: string, pin: string): Promise<PinCheck> {
    this.requireStaff();
    if (findActiveStaff(this.database, managerId)?.role !== 'manager') {
      throw new RuleError('managerNeeded', 'A manager must approve this');
    }
    const check = await this.checkPin(managerId, pin, () => undefined);
    // The screen may have locked, or the role may have changed, while the PIN was being checked.
    this.requireStaff();
    if (check.kind === 'right' && check.staff.role !== 'manager') {
      throw new RuleError('managerNeeded', 'A manager must approve this');
    }
    return check;
  }

  private async checkPin(staffId: string, pin: string, saveWithSuccess: () => void): Promise<PinCheck> {
    const attempt = inTransaction(this.database, () => this.countAttempt(staffId));
    if (attempt.waitSeconds > 0) return { kind: 'locked', waitSeconds: attempt.waitSeconds };

    const isRight = await isPinRight(pin, attempt.login.pin);
    const staff = inTransaction(this.database, () => {
      const lockSeconds = pinLockSeconds(attempt.login.wrongPins + 1);
      if (!isRight) this.log(staffId, lockSeconds > 0 ? 'pinLocked' : 'pinWrong');
      // The person or the PIN may have been changed by a sync while the PIN was being checked.
      const login = isRight ? this.findLogin(staffId) : undefined;
      if (login?.pin.hash !== attempt.login.pin.hash) return null;
      saveWrongPins(this.database, staffId, 0, null);
      saveWithSuccess();
      return { staffId, name: login.name, role: login.role };
    });
    if (!staff) return { kind: 'pinWrong', waitSeconds: isRight ? 0 : pinLockSeconds(attempt.login.wrongPins + 1) };
    return { kind: 'right', staff };
  }

  /** Call when the person touches the screen or a key. It cannot open a locked screen. */
  touch(): void {
    if (this.lockIfIdle()) return;
    if (this.current) this.current.lastUsedMs = this.now().getTime();
  }

  /** The signed-in person, or null when the PIN screen must be shown. The cart is kept. */
  staff(): Staff | null {
    if (this.lockIfIdle() || !this.current) return null;
    const staff = findActiveStaff(this.database, this.current.staffId);
    if (!staff) this.current = null;
    return staff ?? null;
  }

  requireStaff(): Staff {
    const staff = this.staff();
    if (!staff) throw new RuleError('notSignedIn', 'Enter your PIN first');
    this.touch();
    return staff;
  }

  /** A manager chose a new PIN that somebody already has. */
  countPinInUse(): void {
    if (!this.current) return;
    this.log(this.current.staffId, 'pinInUse');
    this.current.pinsInUse += 1;
    if (this.current.pinsInUse >= maximumPinsInUse) this.end('screenLocked');
  }

  signOut(): void {
    this.end('staffSignedOut');
  }

  private lockIfIdle(): boolean {
    if (!this.current) return false;
    // A clock that was moved in either direction also locks.
    if (Math.abs(this.now().getTime() - this.current.lastUsedMs) < idleLimitMs) return false;
    this.end('screenLocked');
    return true;
  }

  private end(action: SessionAction): void {
    if (!this.current) return;
    const { staffId } = this.current;
    this.current = null;
    this.log(staffId, action);
  }

  private findLogin(staffId: string): StaffLogin | undefined {
    return readStaffLogins(this.database).find((login) => login.staffId === staffId);
  }

  /** Counts the attempt as wrong before the slow check, so closing the app cannot avoid the count. */
  private countAttempt(staffId: string): { login: StaffLogin; waitSeconds: number } {
    const login = this.findLogin(staffId);
    if (!login) throw new RuleError('staffNotAllowed', 'This person cannot sign in here');
    const waitSeconds = this.secondsToWait(login);
    if (waitSeconds > 0) return { login, waitSeconds };
    const lockSeconds = pinLockSeconds(login.wrongPins + 1);
    saveWrongPins(this.database, staffId, login.wrongPins + 1, lockSeconds > 0 ? this.timeAfter(lockSeconds) : null);
    return { login, waitSeconds: 0 };
  }

  private secondsToWait(login: StaffLogin): number {
    if (login.lockedUntil === null) return 0;
    const fullWait = pinLockSeconds(login.wrongPins);
    const left = Math.ceil((Date.parse(login.lockedUntil) - this.now().getTime()) / 1_000);
    if (left <= fullWait) return Math.max(0, left);
    // The clock was moved back. Start the wait again, so nobody is locked out for a day.
    saveWrongPins(this.database, login.staffId, login.wrongPins, this.timeAfter(fullWait));
    return fullWait;
  }

  private timeAfter(seconds: number): string {
    return new Date(this.now().getTime() + seconds * 1_000).toISOString();
  }

  private log(staffId: string, action: SessionAction): void {
    const now = this.now();
    insertActivity(this.database, {
      activityId: createUuidV7(now),
      action,
      recordId: staffId,
      staffId,
      happenedAt: now.toISOString(),
    });
  }
}
