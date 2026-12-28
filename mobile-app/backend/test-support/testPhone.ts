import 'fake-indexeddb/auto';
import { pbkdf2Sync, randomBytes } from 'node:crypto';
import assert from 'node:assert/strict';
import type { StaffRole } from '@ruby/business-rules';
import { phonePinHashSettings, type SavedPin } from '@ruby/contracts';
import { applyStaffList, openDatabase, read, write, type Transaction } from '@ruby/mobile-database';
import { testNow } from '@ruby/orders/test-support';
import { IDBFactory } from 'fake-indexeddb';
import { PhoneApp } from '../src/app/phoneApp.ts';
import { runAction } from '../src/app/runAction.ts';
import type { ActionAnswer, ActionInputs, ActionName, ActionResults } from '../src/bridge/index.ts';
import { createPhoneCloud, type Fetch } from '../src/cloud/phoneCloud.ts';

export const cashier = { staffId: '01900000-0000-7000-8000-000000000001', pin: '5830' };
export const manager = { staffId: '01900000-0000-7000-8000-000000000002', pin: '583021' };

/** Makes the hash with another library than the phone uses, so the two check each other. */
export function hashPhonePin(pin: string): SavedPin {
  const { rounds, hashBytes, saltBytes } = phonePinHashSettings;
  const salt = randomBytes(saltBytes);
  return { salt: salt.toString('hex'), hash: pbkdf2Sync(pin, salt, rounds, hashBytes, 'sha256').toString('hex') };
}
const pins = new Map([cashier, manager].map(({ staffId, pin }) => [staffId, hashPhonePin(pin)]));

const noInternet: Fetch = () => Promise.reject(new TypeError('Failed to fetch'));

/** One phone: its storage stays when the app is closed and opened again. */
export class TestPhone {
  time = testNow;
  readonly factory = new IDBFactory();
  readonly send: Fetch;
  app!: PhoneApp;

  private constructor(send: Fetch) {
    this.send = send;
  }

  /** An app that was just installed. `prepare` fills its storage as an older version of the app left it. */
  static async install(send: Fetch = noInternet, prepare?: (factory: IDBFactory) => Promise<void>): Promise<TestPhone> {
    const phone = new TestPhone(send);
    await prepare?.(phone.factory);
    await phone.open();
    return phone;
  }

  /** A phone that is set up and has staff. It has no internet. */
  static async ready(): Promise<TestPhone> {
    const phone = await TestPhone.install();
    await write(phone.app.database, (tables) =>
      tables.saveSetting('device', {
        deviceId: '01900000-0000-7000-8000-0000000000a1',
        numberSeries: 'M1',
        dayEndMinutes: 240,
        restaurantName: 'Test restaurant',
      }),
    );
    await phone.setStaff();
    return phone;
  }

  /** A ready phone with the cashier signed in and an open shift with Rs 5,000. */
  static async selling(person = cashier): Promise<TestPhone> {
    const phone = await TestPhone.ready();
    await phone.do('signIn', person);
    await phone.do('startShift', { shiftId: '01900000-0000-7000-8000-0000000000f1', openingPaisa: 500_000 as never });
    return phone;
  }

  async open(): Promise<void> {
    const database = await openDatabase({ factory: this.factory });
    this.app = new PhoneApp(database, createPhoneCloud(this.send), { now: () => this.time });
  }

  /** The app is closed at once, as Android does, and opened again. Nobody is signed in then. */
  async reopen(): Promise<void> {
    await this.close();
    await this.open();
  }

  async close(): Promise<void> {
    await this.app.close();
    this.app.database.close();
  }

  wait(seconds: number): void {
    this.time = new Date(this.time.getTime() + seconds * 1_000);
  }

  /** What the screen does: the answer can be a failure. */
  ask<Name extends ActionName>(name: Name, input: ActionInputs[Name]): Promise<ActionAnswer<ActionResults[Name]>> {
    return runAction(this.app, name, input);
  }

  /** The same, for a step that must work. */
  async do<Name extends ActionName>(name: Name, input: ActionInputs[Name]): Promise<ActionResults[Name]> {
    const answer = await this.ask(name, input);
    assert.ok(answer.ok, `${name}: ${answer.ok ? '' : answer.message}`);
    return answer.value;
  }

  async fails<Name extends ActionName>(name: Name, input: ActionInputs[Name]): Promise<string> {
    const answer = await this.ask(name, input);
    assert.ok(!answer.ok, `${name} worked, but it must fail`);
    return answer.code;
  }

  read<Result>(work: (tables: Transaction) => Promise<Result>): Promise<Result> {
    return read(this.app.database, work);
  }

  setStaff(changes: { readonly role?: StaffRole; readonly phonePin?: SavedPin | null } = {}): Promise<void> {
    const person = (staffId: string, name: string, role: StaffRole) => ({
      ...{ staffId, name, role, isActive: true },
      phonePin: pins.get(staffId) ?? null,
    });
    const staff = [
      { ...person(cashier.staffId, 'Test cashier', 'cashier'), ...changes },
      person(manager.staffId, 'Test manager', 'manager'),
    ];
    return write(this.app.database, (tables) => applyStaffList(tables, { staffVersion: 'ab'.repeat(32), staff }));
  }
}
