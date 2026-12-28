import { expectedInDrawer, formatRupees, RuleError, toPaisa, type Paisa } from '@ruby/business-rules';
import {
  closeShift,
  findOpenShift,
  insertCashMovement,
  insertShift,
  inTransaction,
  readDevice,
  readDrawerMoney,
  type OpenShift,
  type SqliteDatabase,
  type Staff,
} from '@ruby/desktop-database';
import { addToOutbox, approvalFor } from '../outbox/addToOutbox.ts';
import { paperTime } from '../printing/preparePaper.ts';
import { openDrawerForCash, queueShiftReport } from '../printing/queuePapers.ts';
import { authorise, logActivity, type Actor } from '../staff/approval.ts';

export function requireShift(database: SqliteDatabase): OpenShift {
  const shift = findOpenShift(database);
  if (!shift) throw new RuleError('shiftNotOpen', 'Start a shift first');
  return shift;
}

export function startShift(
  database: SqliteDatabase,
  request: { readonly shiftId: string; readonly openingPaisa: Paisa },
  staff: Staff,
  now: Date,
): void {
  inTransaction(database, () => {
    const open = findOpenShift(database);
    if (open?.shiftId === request.shiftId) return;
    if (open) throw new RuleError('shiftAlreadyOpen', 'A shift is already open');
    insertShift(database, { ...request, staffId: staff.staffId, openedAt: now.toISOString() });
    const { shiftId: recordId, openingPaisa } = request;
    addToOutbox(database, { kind: 'shiftStarted', recordId, staffId: staff.staffId, payload: { openingPaisa } }, now);
    logActivity(database, staff, 'shiftStarted', request.shiftId, formatRupees(request.openingPaisa), now);
  });
}

/** Cash that is no sale. A cashier needs a manager for it. */
export function moveCash(
  database: SqliteDatabase,
  request: {
    readonly movementId: string;
    readonly direction: 'in' | 'out';
    readonly amountPaisa: Paisa;
    readonly reason: string;
  },
  actor: Actor,
  now: Date,
): void {
  inTransaction(database, () => {
    const { shiftId } = requireShift(database);
    const inDrawer = expectedInDrawer(readDrawerMoney(database, shiftId));
    const isNew = insertCashMovement(database, {
      ...request,
      shiftId,
      staffId: actor.staff.staffId,
      movedAt: now.toISOString(),
    });
    if (!isNew) return;
    if (request.direction === 'out' && request.amountPaisa > inDrawer) {
      throw new RuleError('drawerTooLow', `The drawer should have only ${formatRupees(inDrawer)}`);
    }
    const { movementId: recordId, direction, amountPaisa, reason } = request;
    const detail = `${formatRupees(request.amountPaisa)}, ${reason}`;
    const approvalId = authorise(database, actor, { action: 'openDrawerWithoutSale', recordId, reason, detail }, now);
    const approval = approvalFor(approvalId, actor.manager);
    const payload = { movementId: recordId, direction, amountPaisa, reason, approval };
    addToOutbox(database, { kind: 'cashMoved', recordId: shiftId, staffId: actor.staff.staffId, payload }, now);
    logActivity(
      database,
      actor.staff,
      request.direction === 'in' ? 'cashPutIn' : 'cashTakenOut',
      recordId,
      detail,
      now,
    );
    openDrawerForCash(database, now);
  });
}

/** Opens the drawer without any cash movement, for example to give change. It is always logged (PRN-27). */
export function openDrawer(database: SqliteDatabase, reason: string, actor: Actor, now: Date): void {
  inTransaction(database, () => {
    const { shiftId: recordId } = requireShift(database);
    authorise(database, actor, { action: 'openDrawerWithoutSale', recordId, reason, detail: reason }, now);
    logActivity(database, actor.staff, 'drawerOpened', recordId, reason, now);
    openDrawerForCash(database, now);
  });
}

/** Saves what was counted and what should have been there. A closed shift can never be changed. */
export function endShift(
  database: SqliteDatabase,
  request: { readonly shiftId: string; readonly countedPaisa: Paisa },
  staff: Staff,
  now: Date,
): { readonly differencePaisa: Paisa } {
  return inTransaction(database, () => {
    const shift = requireShift(database);
    if (shift.shiftId !== request.shiftId) throw new RuleError('shiftNotOpen', 'This shift is already closed');
    const money = readDrawerMoney(database, shift.shiftId);
    const expectedPaisa = expectedInDrawer(money);
    closeShift(database, { ...request, staffId: staff.staffId, closedAt: now.toISOString(), expectedPaisa });
    const payload = { countedPaisa: request.countedPaisa, expectedPaisa };
    addToOutbox(database, { kind: 'shiftClosed', recordId: shift.shiftId, staffId: staff.staffId, payload }, now);
    const differencePaisa = toPaisa(request.countedPaisa - expectedPaisa);
    logActivity(database, staff, 'shiftClosed', shift.shiftId, describe(request.countedPaisa, differencePaisa), now);
    const report = {
      counterName: readDevice(database).numberSeries,
      openedBy: shift.openedByName,
      openedAt: paperTime(shift.openedAt),
      closedBy: staff.name,
      closedAt: paperTime(now.toISOString()),
      money,
      countedPaisa: request.countedPaisa,
    };
    queueShiftReport(database, report, now);
    return { differencePaisa };
  });
}

function describe(countedPaisa: Paisa, differencePaisa: Paisa): string {
  const counted = `counted ${formatRupees(countedPaisa)}`;
  if (differencePaisa === 0) return `${counted}, cash matches`;
  const size = formatRupees(toPaisa(Math.abs(differencePaisa)));
  return `${counted}, ${differencePaisa < 0 ? 'short by' : 'over by'} ${size}`;
}
