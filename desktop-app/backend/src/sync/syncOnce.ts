import { createHash } from 'node:crypto';
import {
  canonicalJson,
  maximumEntriesPerRequest,
  maximumRequestBytes,
  type ChangesResponse,
  type SendEntriesResponse,
  type SyncEntry,
} from '@ruby/contracts';
import {
  addPeople,
  applyMenuItems,
  applyOrder,
  applyStaffList,
  applyStock,
  confirmEntry,
  inTransaction,
  hasUnsentEntry,
  readDevice,
  readEntriesFrom,
  readFeedPlace,
  readLastSequence,
  readMissingPictures,
  readPreviousDevices,
  readStaffVersion,
  readWaitingEntries,
  saveClockDifference,
  saveFeedPlace,
  saveMenuPicture,
  saveSyncSuccess,
  type SqliteDatabase,
} from '@ruby/desktop-database';
import type { CloudAnswer, CloudClient } from '../cloud/cloudClient.ts';

export type SyncResult =
  | { readonly kind: 'upToDate' }
  | { readonly kind: 'refused' | 'unknown'; readonly code: string; readonly retryAfterSeconds: number };

/** The part of the cloud that sync uses. */
export type SyncCloud = Pick<CloudClient, 'sendEntries' | 'readChanges' | 'readPicture' | 'readStaff'>;

export interface SyncJob {
  readonly database: SqliteDatabase;
  readonly cloud: SyncCloud;
  readonly signal: AbortSignal;
  /** Asked before each request. Smaller after failures, so that a weak connection can still finish one. */
  readonly batchSize: () => number;
  /** Called each time something was sent or read and saved. */
  readonly onProgress?: () => void;
}

/** Room for the request's own fields around the entries. */
const maximumEntryBytes = maximumRequestBytes - 1_024;

/** Sends everything that is waiting, then reads everything new. Stops at the first problem. */
export async function syncOnce(job: SyncJob): Promise<SyncResult> {
  const sent = await sendEverything(job);
  if (sent.kind !== 'upToDate') return sent;
  const read = await readNewChanges(job);
  if (read.kind !== 'upToDate') return read;
  saveSyncSuccess(job.database, new Date().toISOString());
  return read;
}

/** First what is left from before a backup was put back, then the entries of this PC as it is now. */
async function sendEverything(job: SyncJob): Promise<SyncResult> {
  const previous = readPreviousDevices(job.database).reverse();
  for (const { deviceId } of [...previous, readDevice(job.database)]) {
    const sent = await sendWaiting(job, deviceId, null);
    if (sent.kind !== 'upToDate') return sent;
  }
  return { kind: 'upToDate' };
}

/**
 * Sends entries in order, one request at a time. An entry is marked confirmed only after the cloud says so.
 * With `resendFrom`, it starts at that number even if those entries were confirmed before. This happens
 * when the cloud was restored from a backup and asks for entries it no longer has.
 */
async function sendWaiting(job: SyncJob, deviceId: string, resendFrom: number | null): Promise<SyncResult> {
  const { database, cloud, signal, batchSize } = job;
  let next = resendFrom;
  for (;;) {
    const found =
      next === null
        ? readWaitingEntries(database, deviceId, batchSize())
        : readEntriesFrom(database, deviceId, next, batchSize());
    const entries = fitInRequest(found);
    const [first] = entries;
    if (!first) return { kind: 'upToDate' };

    const answer = await cloud.sendEntries({ deviceTime: new Date().toISOString(), entries }, signal);
    if (answer.kind === 'ok') {
      if (!answersEvery(entries, answer.body)) return unknown('answerIncomplete');
      saveAnswer(database, answer.body);
      job.onProgress?.();
      if (next !== null) next = (entries.at(-1)?.sequence ?? next) + 1;
    } else if (isAskingForEarlier(answer, first)) {
      next = answer.expectedSequence;
      if (readEntriesFrom(database, deviceId, next, 1)[0]?.sequence !== next) return toResult(answer);
    } else {
      return toResult(answer);
    }
  }
}

function fitInRequest(entries: readonly SyncEntry[]): SyncEntry[] {
  let bytes = 0;
  return entries.slice(0, maximumEntriesPerRequest).filter((entry, index) => {
    bytes += Buffer.byteLength(JSON.stringify(entry)) + 1;
    return index === 0 || bytes <= maximumEntryBytes;
  });
}

function answersEvery(entries: readonly SyncEntry[], body: SendEntriesResponse): boolean {
  const answered = new Set(body.results.map((result) => result.mutationId));
  return entries.every((entry) => answered.has(entry.mutationId) && entry.sequence <= body.confirmedSequence);
}

function saveAnswer(database: SqliteDatabase, body: SendEntriesResponse): void {
  const confirmedAt = new Date().toISOString();
  inTransaction(database, () => {
    for (const result of body.results) confirmEntry(database, result, confirmedAt);
    saveClockDifference(database, body.clockDifferenceSeconds);
  });
}

type Refused = Extract<CloudAnswer<never>, { kind: 'refused' }>;

function isAskingForEarlier(
  answer: Exclude<CloudAnswer<never>, { kind: 'ok' }>,
  first: SyncEntry,
): answer is Refused & { readonly expectedSequence: number } {
  return (
    answer.kind === 'refused' &&
    answer.code === 'sequenceGap' &&
    answer.expectedSequence !== null &&
    answer.expectedSequence < first.sequence
  );
}

const mostRereads = 10;

/** Reads the feed in pages. Each page and the new position are saved together. */
async function readNewChanges(job: SyncJob): Promise<SyncResult> {
  const { database, cloud, signal, batchSize } = job;
  const { deviceId } = readDevice(database);
  let resent = false;
  let rereads = 0;
  for (;;) {
    const place = readFeedPlace(database);
    const answer = await cloud.readChanges(place, batchSize(), signal);
    if (answer.kind !== 'ok') {
      if (answer.kind !== 'refused' || answer.code !== 'feedChanged' || place.position === 0) return toResult(answer);
      // The cloud was restored from a backup. Reading again from the start is safe: nothing is added twice.
      saveFeedPlace(database, { position: 0, mark: '' });
      const sent = await checkPreviousDevices(job);
      if (sent.kind !== 'upToDate') return sent;
      continue;
    }
    if (answer.body.nextPosition < place.position) return unknown('answerGoesBackwards');
    // The page shows records without the newest work of this PC. That work goes first, and the page is read again.
    const missing: SyncEntry | undefined = readEntriesFrom(database, deviceId, answer.body.confirmedSequence + 1, 1)[0];
    const resendFrom: number | null = missing && !resent ? missing.sequence : null;
    if (resendFrom !== null || isWorkWaiting(database, answer.body)) {
      if (rereads >= mostRereads) return unknown('tooManyChanges');
      rereads += 1;
      resent ||= resendFrom !== null;
      const sent = await (resendFrom === null ? sendEverything(job) : sendWaiting(job, deviceId, resendFrom));
      if (sent.kind !== 'upToDate') return sent;
      continue;
    }
    applyChanges(database, answer.body);
    rereads = 0;
    if (answer.body.nextPosition > place.position) job.onProgress?.();
    if (!answer.body.hasMore) return readTheRest(job, answer.body.staffVersion);
    if (answer.body.nextPosition === place.position) return unknown('answerDoesNotMove');
  }
}

/** Sends the last entry of each earlier ID again. If the cloud lost older ones too, it asks for them. */
async function checkPreviousDevices(job: SyncJob): Promise<SyncResult> {
  for (const { deviceId } of readPreviousDevices(job.database)) {
    const last = readLastSequence(job.database, deviceId);
    const sent = last === null ? null : await sendWaiting(job, deviceId, last);
    if (sent && sent.kind !== 'upToDate') return sent;
  }
  return { kind: 'upToDate' };
}

async function readTheRest(job: SyncJob, staffVersion: string): Promise<SyncResult> {
  const staff = await readStaffIfNew(job, staffVersion);
  return staff.kind === 'upToDate' ? readPictures(job) : staff;
}

/** Photos that another device added to the menu. */
async function readPictures({ database, cloud, signal }: SyncJob): Promise<SyncResult> {
  for (const pictureId of readMissingPictures(database)) {
    const answer = await cloud.readPicture(pictureId, signal);
    if (answer.kind === 'ok') {
      saveMenuPicture(database, pictureId, Buffer.from(answer.body.image, 'base64'), new Date().toISOString());
    } else if (answer.kind !== 'refused' || answer.code !== 'pictureUnknown') {
      return toResult(answer);
    }
  }
  return { kind: 'upToDate' };
}

async function readStaffIfNew(job: SyncJob, staffVersion: string): Promise<SyncResult> {
  if (staffVersion === readStaffVersion(job.database)) return { kind: 'upToDate' };
  const answer = await job.cloud.readStaff(job.signal);
  if (answer.kind !== 'ok') return toResult(answer);
  applyStaffList(job.database, answer.body);
  return { kind: 'upToDate' };
}

const isWorkWaiting = (database: SqliteDatabase, page: ChangesResponse): boolean =>
  hasUnsentEntry(database, [
    ...page.orders.map((order) => order.orderId),
    ...page.menuItems.map((item) => item.menuItemId),
    ...page.stockItems.map((item) => item.stockItemId),
  ]);

function applyChanges(database: SqliteDatabase, page: ChangesResponse): void {
  inTransaction(database, () => {
    addPeople(database, page.people);
    for (const order of page.orders) {
      applyOrder(database, order, createHash('sha256').update(canonicalJson(order)).digest('hex'));
    }
    applyMenuItems(database, page.menuItems);
    applyStock(database, page.stockItems, page.stockMovements);
    saveFeedPlace(database, { position: page.nextPosition, mark: page.nextMark });
  });
}

const unknown = (code: string): SyncResult => ({ kind: 'unknown', code, retryAfterSeconds: 0 });

function toResult(answer: Exclude<CloudAnswer<never>, { kind: 'ok' }>): SyncResult {
  const code = answer.kind === 'refused' ? answer.code : answer.reason;
  return { kind: answer.kind, code, retryAfterSeconds: answer.retryAfterSeconds };
}
