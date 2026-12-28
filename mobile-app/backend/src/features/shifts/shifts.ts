import { expectedInDrawer, formatRupees, RuleError, toPaisa, type DrawerMoney, type Paisa } from '@ruby/business-rules';
import {
  findOpenShift,
  putShift,
  readDrawerMoney,
  write,
  type CashMovement,
  type ShiftRecord,
  type Staff,
  type Transaction,
} from '@ruby/mobile-database';
import { addToOutbox, approvalFor } from '../outbox/addToOutbox.ts';
import { authorise, logActivity, type Actor } from '../staff/approval.ts';

export async function requireShift(tables: Transaction): Promise<ShiftRecord> {
  const shift = await findOpenShift(tables);
  if (!shift) throw new RuleError('shiftNotOpen', 'Start a shift first');
  return shift;
}

/** Every phone has its own cash and its own shift, as every counter does. */
export const startShift = (
  database: IDBDatabase,
  request: { readonly shiftId: string; readonly openingPaisa: Paisa },
  { staffId }: Staff,
  now: Date,
): Promise<void> =>
  write(database, async (tables) => {
    const { shiftId, openingPaisa } = request;
    const open = await findOpenShift(tables);
    if (open?.shiftId === shiftId) return;
    if (open) throw new RuleError('shiftAlreadyOpen', 'A shift is already open');
    const shift = {
      shiftId,
      openingPaisa,
      openedBy: staffId,
      openedAt: now.toISOString(),
      movements: [],
      closed: null,
    };
    await putShift(tables, shift);
    await addToOutbox(tables, { kind: 'shiftStarted', recordId: shiftId, staffId, payload: { openingPaisa } }, now);
    await logActivity(tables, { staffId }, 'shiftStarted', shiftId, formatRupees(openingPaisa), now);
  });

/** Cash that is no sale. A cashier needs a manager for it. */
export const moveCash = (
  database: IDBDatabase,
  request: Omit<CashMovement, 'staffId' | 'movedAt'>,
  actor: Actor,
  now: Date,
): Promise<void> =>
  write(database, async (tables) => {
    const { movementId, direction, amountPaisa, reason } = request;
    const { staffId } = actor.staff;
    const shift = await requireShift(tables);
    if (shift.movements.some((movement) => movement.movementId === movementId)) return;
    const inDrawer = expectedInDrawer(await readDrawerMoney(tables, shift));
    if (direction === 'out' && amountPaisa > inDrawer) {
      throw new RuleError('drawerTooLow', `There should be only ${formatRupees(inDrawer)}`);
    }
    const detail = `${formatRupees(amountPaisa)}, ${reason}`;
    const asked = { action: 'openDrawerWithoutSale', recordId: movementId, reason, detail } as const;
    const approvalId = await authorise(tables, actor, asked, now);
    const movement = { movementId, direction, amountPaisa, reason };
    const payload = { ...movement, approval: approvalFor(approvalId, actor.manager) };
    await putShift(tables, {
      ...shift,
      movements: [...shift.movements, { ...movement, staffId, movedAt: now.toISOString() }],
    });
    await addToOutbox(tables, { kind: 'cashMoved', recordId: shift.shiftId, staffId, payload }, now);
    await logActivity(tables, actor.staff, direction === 'in' ? 'cashPutIn' : 'cashTakenOut', movementId, detail, now);
  });

export interface ClosedShift {
  readonly differencePaisa: Paisa;
  readonly money: DrawerMoney;
  readonly countedPaisa: Paisa;
}

/** Saves what was counted and what should have been there. A closed shift can never be changed. */
export const endShift = (
  database: IDBDatabase,
  request: { readonly shiftId: string; readonly countedPaisa: Paisa },
  { staffId }: Staff,
  now: Date,
): Promise<ClosedShift> =>
  write(database, async (tables) => {
    const { shiftId, countedPaisa } = request;
    const earlier = await tables.get('shifts', shiftId);
    // The same tap again, or the answer was lost.
    if (earlier?.closed?.countedPaisa === countedPaisa) return toClosed(earlier.closed);
    const shift = await requireShift(tables);
    if (shift.shiftId !== shiftId) throw new RuleError('shiftNotOpen', 'This shift is already closed');
    const money = await readDrawerMoney(tables, shift);
    const expectedPaisa = expectedInDrawer(money);
    const closed = { closedBy: staffId, closedAt: now.toISOString(), countedPaisa, expectedPaisa, money };
    await putShift(tables, { ...shift, closed });
    const payload = { countedPaisa, expectedPaisa };
    await addToOutbox(tables, { kind: 'shiftClosed', recordId: shiftId, staffId, payload }, now);
    const answer = toClosed(closed);
    await logActivity(tables, { staffId }, 'shiftClosed', shiftId, describe(countedPaisa, answer.differencePaisa), now);
    return answer;
  });

const toClosed = ({ countedPaisa, expectedPaisa, money }: NonNullable<ShiftRecord['closed']>): ClosedShift => ({
  differencePaisa: toPaisa(countedPaisa - expectedPaisa),
  money,
  countedPaisa,
});

function describe(countedPaisa: Paisa, differencePaisa: Paisa): string {
  const counted = `counted ${formatRupees(countedPaisa)}`;
  if (differencePaisa === 0) return `${counted}, cash matches`;
  const size = formatRupees(toPaisa(Math.abs(differencePaisa)));
  return `${counted}, ${differencePaisa < 0 ? 'short by' : 'over by'} ${size}`;
}
