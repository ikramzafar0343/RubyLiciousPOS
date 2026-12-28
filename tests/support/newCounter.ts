import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createUuidV7, type StaffRole } from '@ruby/business-rules';
import type { ManagerProof } from '@ruby/contracts';
import {
  connectToCloud,
  prepareStaffChange,
  sendStaffChange,
  setUpCounter,
  StaffSession,
  syncOnce,
  type SetupResult,
  type StaffChangeResult,
  type SyncResult,
} from '@ruby/desktop-backend';
import { createTestKeeper } from '@ruby/desktop-backend/test-support/keeper';
import { openDatabase } from '@ruby/desktop-database';

const never = new AbortController().signal;

/** A PC with an empty database, as it is after installing the app. */
export class NewCounter {
  readonly keeper = createTestKeeper();
  private readonly folder = mkdtempSync(join(tmpdir(), 'ruby-pos-new-'));
  database = openDatabase(join(this.folder, 'pos.db'));

  /** Whoever is signed in on this PC. A manager given to `addPerson` stays signed in. */
  session = new StaffSession(this.database);

  setUp(address: string, code: string): Promise<SetupResult> {
    return setUpCounter(this.database, this.keeper, address, code, never);
  }

  async sync(address: string): Promise<SyncResult> {
    const cloud = await connectToCloud(this.database, this.keeper, address);
    return syncOnce({ database: this.database, cloud, signal: never, batchSize: () => 50 });
  }

  async addPerson(
    address: string,
    person: { name: string; role: StaffRole; pin: string },
    manager: ManagerProof | null,
  ): Promise<{ staffId: string; result: StaffChangeResult }> {
    if (manager) await this.session.signIn(manager.staffId, manager.pin);
    const staffId = createUuidV7(new Date());
    const { pin, ...form } = person;
    const change = await prepareStaffChange(this.database, this.session, {
      ...form,
      staffId,
      isActive: true,
      newPin: pin,
    });
    const cloud = await connectToCloud(this.database, this.keeper, address);
    return { staffId, result: await sendStaffChange(this.database, cloud, change, manager, never) };
  }

  restart(): void {
    this.database.close();
    this.database = openDatabase(join(this.folder, 'pos.db'));
    this.session = new StaffSession(this.database);
  }

  close(): void {
    this.database.close();
    rmSync(this.folder, { recursive: true });
  }
}
