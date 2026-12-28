import { createHash } from 'node:crypto';
import { checkPermission, type StaffRole } from '@ruby/business-rules';
import {
  canonicalJson,
  orderCreatedPayloadSchema,
  type EntryResult,
  type OrderCreatedPayload,
  type ReceivedEntry,
  type SendEntriesRequest,
  type SendEntriesResponse,
} from '@ruby/contracts';
import { Ajv } from 'ajv';
import type { Pool, PoolClient } from 'pg';
import { inRestaurant } from '../../../platform/database.ts';
import { ApiProblem } from '../../../platform/problem.ts';
import type { VerifiedDevice } from '../../devices/identifyDevice.ts';
import { requireActiveDevice } from '../../devices/infrastructure/devices.ts';
import { findOrderProblem } from '../domain/checkOrder.ts';
import { checkVersion } from '../domain/checkVersion.ts';
import { planBatch, type BatchRefusal, type FingerprintedEntry } from '../domain/planBatch.ts';
import { addToFeed } from '../infrastructure/feed.ts';
import { findStaffRoles, tryInsertOrders, type NewOrder } from '../infrastructure/orders.ts';
import {
  findReceipts,
  findRecordsInReview,
  insertReceipts,
  lockDevice,
  updateDevice,
  type LockedDevice,
} from '../infrastructure/receipts.ts';

const isOrderPayload = new Ajv({ allowUnionTypes: true }).compile<OrderCreatedPayload>(orderCreatedPayloadSchema);

/**
 * Saves a batch from one device exactly once. Records, receipts, the device's position and the feed are
 * committed together. When this returns, everything in the answer is safely stored.
 */
export async function receiveEntries(
  pool: Pool,
  device: VerifiedDevice,
  request: SendEntriesRequest,
  now: Date,
): Promise<SendEntriesResponse> {
  const authorId = checkEnvelopes(request.entries);
  const batch = request.entries.map((entry) => ({ entry, fingerprint: fingerprintOf(entry) }));
  const clockDifferenceSeconds = Math.round((Date.parse(request.deviceTime) - now.getTime()) / 1_000);
  if (!Number.isSafeInteger(clockDifferenceSeconds)) {
    throw new ApiProblem(400, 'requestInvalid', 'The device time is not a real time');
  }

  return inRestaurant(pool, device.restaurantId, async (client) => {
    const locked = await lockAuthor(client, device.deviceId, authorId);
    const receipts = await findReceipts(
      client,
      batch.map(({ entry }) => entry.mutationId),
    );
    const plan = planBatch(batch, authorId, locked.lastSequence, receipts);
    if (plan.kind === 'refused') throw refuse(plan.code, plan.expectedSequence);

    const reasons = await applyEntries(client, device.restaurantId, locked, plan.fresh);
    const results = plan.fresh.map(({ entry }): EntryResult => {
      const reviewReason = reasons.get(entry.mutationId) ?? null;
      return {
        mutationId: entry.mutationId,
        sequence: entry.sequence,
        outcome: reviewReason === null ? 'applied' : 'needsReview',
        reviewReason,
      };
    });
    if (results.length > 0) await insertReceipts(client, device.restaurantId, plan.fresh, results);

    const confirmedSequence = results.at(-1)?.sequence ?? locked.lastSequence;
    await updateDevice(client, authorId, confirmedSequence, clockDifferenceSeconds);
    await addToFeed(
      client,
      device.restaurantId,
      results.filter((result) => result.outcome === 'applied').map((result) => result.mutationId),
    );
    return { results: [...plan.repeated, ...results], confirmedSequence, clockDifferenceSeconds };
  });
}

/**
 * The device that made the entries: the sender itself, or an ID that the sender had before a backup was put
 * back. `isTrusted` is false for a blocked device, whose sales go to review only (SYN-20).
 */
async function lockAuthor(client: PoolClient, senderId: string, authorId: string): Promise<Author> {
  if (authorId === senderId) {
    const own = await lockDevice(client, senderId);
    return { ...own, isTrusted: own.status === 'active' };
  }
  const author = await lockDevice(client, authorId);
  if (author.replacedBy !== senderId) throw notYours();
  await requireActiveDevice(client, senderId);
  return { ...author, isTrusted: author.status === 'replaced' };
}

interface Author extends LockedDevice {
  readonly isTrusted: boolean;
}

const notYours = (): ApiProblem => new ApiProblem(403, 'deviceMismatch', 'These entries belong to a different device');

/** Returns the one device that made all these entries. */
function checkEnvelopes(entries: readonly ReceivedEntry[]): string {
  const authorId = entries[0]?.deviceId ?? '';
  if (entries.some((entry) => entry.deviceId !== authorId)) throw notYours();
  // Only a newer version waits: it works again when the cloud is updated. See findEntryProblem for older ones.
  if (entries.some((entry) => checkVersion(entry.schemaVersion) === 'tooNew')) {
    throw new ApiProblem(409, 'schemaVersionUnsupported', 'This app version cannot sync with the cloud');
  }
  return authorId;
}

/** Saves what it can. Returns the reason for every entry that a person must look at instead. */
async function applyEntries(
  client: PoolClient,
  restaurantId: string,
  device: Author,
  fresh: readonly FingerprintedEntry[],
): Promise<ReadonlyMap<string, string>> {
  if (fresh.length === 0) return new Map();
  const entries = fresh.map(({ entry }) => entry);
  const alreadyInReview = await findRecordsInReview(
    client,
    entries.map((entry) => entry.recordId),
  );
  const roles = await findStaffRoles(
    client,
    entries.map((entry) => entry.staffId),
  );

  /** Takes entries strictly in order, so a problem affects only later entries for the same record. */
  const goThrough = async (save: (order: NewOrder) => Promise<string | null>): Promise<Map<string, string>> => {
    const reasons = new Map<string, string>();
    const inReview = new Set(alreadyInReview);
    for (const entry of entries) {
      const reason = inReview.has(entry.recordId)
        ? 'earlierEntryInReview'
        : (findEntryProblem(entry, device, roles.get(entry.staffId)) ?? (await save(toNewOrder(entry))));
      if (reason === null) continue;
      reasons.set(entry.mutationId, reason);
      inReview.add(entry.recordId);
    }
    return reasons;
  };

  // Normally all orders are saved together. If the database refuses one, each is tried alone to find it.
  const orders: NewOrder[] = [];
  const reasons = await goThrough((order) => {
    orders.push(order);
    return Promise.resolve(null);
  });
  if (orders.length === 0 || (await tryInsertOrders(client, restaurantId, orders)) === null) return reasons;
  return goThrough((order) => tryInsertOrders(client, restaurantId, [order]));
}

function findEntryProblem(entry: ReceivedEntry, device: Author, role: StaffRole | undefined): string | null {
  if (!device.isTrusted) return 'deviceBlocked';
  // Updating the app cannot change a saved entry, so refusing it would block this device for ever.
  if (checkVersion(entry.schemaVersion) === 'tooOld') return 'schemaVersionTooOld';
  if (entry.kind !== 'orderCreated') return 'kindUnknown';
  if (!isOrderPayload(entry.payload)) return 'payloadInvalid';
  // A staff member who has since been removed still made this sale, so only an unknown one is a problem.
  if (role === undefined) return 'staffUnknown';
  if (checkPermission(role, 'createOrder') !== 'allowed') return 'staffNotAllowed';
  if (entry.payload.payment && checkPermission(role, 'takePayment') !== 'allowed') return 'staffNotAllowed';
  return findOrderProblem(entry.payload, device.numberSeries);
}

function toNewOrder(entry: ReceivedEntry): NewOrder {
  if (!isOrderPayload(entry.payload)) throw new Error('Only a checked order can be saved');
  return {
    mutationId: entry.mutationId,
    orderId: entry.recordId,
    deviceId: entry.deviceId,
    staffId: entry.staffId,
    occurredAt: entry.occurredAt,
    order: entry.payload,
  };
}

function fingerprintOf(entry: ReceivedEntry): string {
  return createHash('sha256').update(canonicalJson(entry)).digest('hex');
}

const refusalTitles: Readonly<Record<BatchRefusal, string>> = {
  entriesOutOfOrder: 'Entries must be sent in order with no number missing',
  mutationReused: 'This entry ID was already used for something different',
  sequenceReused: 'This entry number was already used for something different',
  sequenceGap: 'An earlier entry from this device is missing',
};

function refuse(code: BatchRefusal, expectedSequence: number | undefined): ApiProblem {
  return new ApiProblem(
    code === 'entriesOutOfOrder' ? 400 : 409,
    code,
    refusalTitles[code],
    expectedSequence === undefined ? {} : { expectedSequence },
  );
}
