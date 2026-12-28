import { isUuid, type StaffRole } from '@ruby/business-rules';
import { isEntryKind, payloadSchemas, type EntryKind, type EntryPayloads, type ReceivedEntry } from '@ruby/contracts';
import { Ajv, type ValidateFunction } from 'ajv';
import type { PoolClient } from 'pg';
import { actionOfKind, checkAuthority } from '../domain/checkAuthority.ts';
import { findOrderProblem } from '../domain/checkOrder.ts';
import { findOrderChangeProblem } from '../domain/checkOrderChange.ts';
import { checkVersion } from '../domain/checkVersion.ts';
import { insertActivity, saveApproval } from '../infrastructure/activity.ts';
import { saveMenuItem, saveMenuPicture } from '../infrastructure/menu.ts';
import { lockOrders, saveOrderChange } from '../infrastructure/orderChanges.ts';
import { findStaffRoles, insertOrders, type NewOrder } from '../infrastructure/orders.ts';
import { findRecordsInReview, isBlockingReason } from '../infrastructure/receipts.ts';
import { saveCashMovement, saveShiftClose, saveShiftStart } from '../infrastructure/shifts.ts';
import { saveStockItem, saveStockMovement } from '../infrastructure/stock.ts';
import { trySave, type Author } from '../infrastructure/trySave.ts';

export interface SendingDevice {
  readonly numberSeries: string;
  /** False for a blocked device, whose work goes to review only (SYN-20). */
  readonly isTrusted: boolean;
}

/** One entry whose payload was checked against the shape of its kind. */
type Fact = { [Kind in EntryKind]: { readonly kind: Kind; readonly payload: EntryPayloads[Kind] } }[EntryKind];

const ajv = new Ajv({ allowUnionTypes: true });
const payloadChecks = Object.fromEntries(
  Object.entries(payloadSchemas).map(([kind, schema]) => [kind, ajv.compile(schema)]),
) as Record<EntryKind, ValidateFunction>;

/** Saves what it can, strictly in order. Returns the reason for every entry that a person must look at instead. */
export async function applyEntries(
  client: PoolClient,
  restaurantId: string,
  device: SendingDevice,
  entries: readonly ReceivedEntry[],
): Promise<ReadonlyMap<string, string>> {
  const reasons = new Map<string, string>();
  if (entries.length === 0) return reasons;
  const recordIds = entries.map((entry) => entry.recordId);
  const inReview = await findRecordsInReview(client, recordIds);
  const roles = await findStaffRoles(client, entries.flatMap(peopleIn));
  if (entries.some((entry) => entry.kind === 'orderChanged')) await lockOrders(client, recordIds);

  const refuse = (entry: ReceivedEntry, reason: string): void => {
    reasons.set(entry.mutationId, reason);
    if (isBlockingReason(reason)) inReview.add(entry.recordId);
  };
  const isWaiting = (entry: ReceivedEntry): boolean => {
    if (!inReview.has(entry.recordId)) return false;
    reasons.set(entry.mutationId, 'earlierEntryInReview');
    return true;
  };

  // New orders that follow each other are saved together. If the database refuses one, each is tried alone.
  let together: Array<{ entry: ReceivedEntry; order: NewOrder }> = [];
  const saveTogether = async (): Promise<void> => {
    const group = together;
    together = [];
    const save = async (orders: readonly NewOrder[]): Promise<null> => {
      await insertOrders(client, restaurantId, orders);
      return null;
    };
    if (group.length === 0) return;
    if ((await trySave(client, () => save(group.map(({ order }) => order)))) === null) return;
    for (const { entry, order } of group) {
      if (isWaiting(entry)) continue;
      const reason = await trySave(client, () => save([order]));
      if (reason !== null) refuse(entry, reason);
    }
  };

  for (const entry of entries) {
    if (entry.kind !== 'orderCreated') await saveTogether();
    if (isWaiting(entry)) continue;
    const fact = readFact(entry, device);
    const problem = typeof fact === 'string' ? fact : findProblem(fact, entry, device, roles);
    if (typeof fact === 'string' || problem !== null) {
      refuse(entry, problem ?? 'payloadInvalid');
    } else if (fact.kind === 'orderCreated') {
      together.push({ entry, order: { ...entry, orderId: entry.recordId, order: fact.payload } });
    } else {
      const reason = await trySave(client, () => saveFact({ client, restaurantId, entry }, fact));
      if (reason !== null) refuse(entry, reason);
    }
  }
  await saveTogether();
  return reasons;
}

function readFact(entry: ReceivedEntry, device: SendingDevice): Fact | string {
  if (!device.isTrusted) return 'deviceBlocked';
  // Updating the app cannot change a saved entry, so refusing it would block this device for ever.
  if (checkVersion(entry.schemaVersion) === 'tooOld') return 'schemaVersionTooOld';
  const { kind, payload } = entry;
  if (!isEntryKind(kind)) return 'kindUnknown';
  if (!payloadChecks[kind](payload)) return 'payloadInvalid';
  return { kind, payload } as unknown as Fact;
}

function findProblem(
  fact: Fact,
  entry: ReceivedEntry,
  device: SendingDevice,
  roles: ReadonlyMap<string, StaffRole>,
): string | null {
  const by = { staffId: entry.staffId, roles };
  if (fact.kind === 'orderChanged') {
    const { action, approval } = fact.payload;
    return checkAuthority(action, approval, by) ?? findOrderChangeProblem(fact.payload);
  }
  const problem = checkAuthority(actionOfKind[fact.kind], approvalOf(fact), by);
  if (problem !== null || fact.kind !== 'orderCreated') return problem;
  const { payment } = fact.payload;
  return (
    (payment ? checkAuthority('takePayment', null, by) : null) ?? findOrderProblem(fact.payload, device.numberSeries)
  );
}

const approvalOf = ({ payload }: Fact): EntryPayloads['orderChanged']['approval'] =>
  'approval' in payload ? payload.approval : null;

async function saveFact(author: Author, fact: Exclude<Fact, { kind: 'orderCreated' }>): Promise<string | null> {
  const { client, restaurantId, entry } = author;
  const action = fact.kind === 'orderChanged' ? fact.payload.action : actionOfKind[fact.kind];
  const refused = (await saveApproval(author, action, approvalOf(fact))) ?? (await saveRecord(author, fact));
  if (refused !== null) return refused;
  await insertActivity(client, restaurantId, [
    { ...entry, action: fact.kind === 'orderChanged' ? `order.${fact.payload.change}` : fact.kind },
  ]);
  return null;
}

function saveRecord(author: Author, fact: Exclude<Fact, { kind: 'orderCreated' }>): Promise<string | null> {
  switch (fact.kind) {
    case 'orderChanged':
      return saveOrderChange(author, fact.payload);
    case 'shiftStarted':
      return saveShiftStart(author, fact.payload);
    case 'cashMoved':
      return saveCashMovement(author, fact.payload);
    case 'shiftClosed':
      return saveShiftClose(author, fact.payload);
    case 'menuItemSaved':
      return saveMenuItem(author, fact.payload);
    case 'menuPictureAdded':
      return saveMenuPicture(author, fact.payload);
    case 'stockItemSaved':
      return saveStockItem(author, fact.payload);
    case 'stockMoved':
      return saveStockMovement(author, fact.payload);
  }
}

/** Everyone an entry names: who did it, and the manager who approved it. */
function peopleIn(entry: ReceivedEntry): string[] {
  const { approval } = entry.payload as { approval?: { approvedBy?: unknown } | null };
  const approvedBy = approval?.approvedBy;
  return typeof approvedBy === 'string' && isUuid(approvedBy) ? [entry.staffId, approvedBy] : [entry.staffId];
}
