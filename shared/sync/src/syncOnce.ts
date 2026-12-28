import {
  maximumEntriesPerRequest,
  maximumRequestBytes,
  type ChangesResponse,
  type PictureResponse,
  type SendEntriesRequest,
  type SendEntriesResponse,
  type SyncEntry,
} from '@ruby/contracts';
import type { CloudAnswer, Refusal } from './cloudAnswer.ts';
import type { FeedPlace, SyncStore } from './syncStore.ts';

export type SyncResult =
  | { readonly kind: 'upToDate' }
  | { readonly kind: 'refused' | 'unknown'; readonly code: string; readonly retryAfterSeconds: number };

/** The part of the cloud that sync uses. */
export interface SyncCloud<StaffList> {
  sendEntries(request: SendEntriesRequest, signal: AbortSignal): Promise<CloudAnswer<SendEntriesResponse>>;
  readChanges(after: FeedPlace, limit: number, signal: AbortSignal): Promise<CloudAnswer<ChangesResponse>>;
  readPicture(pictureId: string, signal: AbortSignal): Promise<CloudAnswer<PictureResponse>>;
  readStaff(signal: AbortSignal): Promise<CloudAnswer<StaffList>>;
}

export interface SyncJob<StaffList> {
  readonly store: SyncStore<StaffList>;
  readonly cloud: SyncCloud<StaffList>;
  readonly signal: AbortSignal;
  /** Asked before each request. Smaller after failures, so that a weak connection can still finish one. */
  readonly batchSize: () => number;
  /** Called each time something was sent or read and saved. */
  readonly onProgress?: () => void;
}

/** Staff lists only pass through here, so their shape does not matter. */
type Job = SyncJob<unknown>;

/** Room for the request's own fields around the entries. */
const maximumEntryBytes = maximumRequestBytes - 1_024;

/** Sends everything that is waiting, then reads everything new. Stops at the first problem. */
export async function syncOnce<StaffList>(job: SyncJob<StaffList>): Promise<SyncResult> {
  const sent = await sendEverything(job);
  if (sent.kind !== 'upToDate') return sent;
  const read = await readNewChanges(job);
  if (read.kind !== 'upToDate') return read;
  await job.store.saveSuccess();
  return read;
}

/** First what is left from before a backup was put back, then the entries of this PC as it is now. */
async function sendEverything(job: Job): Promise<SyncResult> {
  for (const deviceId of await job.store.deviceIds()) {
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
async function sendWaiting(job: Job, deviceId: string, resendFrom: number | null): Promise<SyncResult> {
  const { store, cloud, signal, batchSize } = job;
  let next = resendFrom;
  for (;;) {
    const found =
      next === null
        ? await store.waitingEntries(deviceId, batchSize())
        : await store.entriesFrom(deviceId, next, batchSize());
    const entries = fitInRequest(found);
    const [first] = entries;
    if (!first) return { kind: 'upToDate' };

    const answer = await cloud.sendEntries({ deviceTime: new Date().toISOString(), entries }, signal);
    if (answer.kind === 'ok') {
      if (!answersEvery(entries, answer.body)) return unknown('answerIncomplete');
      await store.saveAnswer(answer.body);
      job.onProgress?.();
      if (next !== null) next = (entries.at(-1)?.sequence ?? next) + 1;
    } else if (isAskingForEarlier(answer, first)) {
      next = answer.expectedSequence;
      const [earlier] = await store.entriesFrom(deviceId, next, 1);
      if (earlier?.sequence !== next) return toResult(answer);
    } else {
      return toResult(answer);
    }
  }
}

function fitInRequest(entries: readonly SyncEntry[]): SyncEntry[] {
  let bytes = 0;
  return entries.slice(0, maximumEntriesPerRequest).filter((entry, index) => {
    bytes += new TextEncoder().encode(JSON.stringify(entry)).length + 1;
    return index === 0 || bytes <= maximumEntryBytes;
  });
}

function answersEvery(entries: readonly SyncEntry[], body: SendEntriesResponse): boolean {
  const answered = new Set(body.results.map((result) => result.mutationId));
  return entries.every((entry) => answered.has(entry.mutationId) && entry.sequence <= body.confirmedSequence);
}

function isAskingForEarlier(
  answer: Exclude<CloudAnswer<never>, { kind: 'ok' }>,
  first: SyncEntry,
): answer is Refusal & { readonly expectedSequence: number } {
  return (
    answer.kind === 'refused' &&
    answer.code === 'sequenceGap' &&
    answer.expectedSequence !== null &&
    answer.expectedSequence < first.sequence
  );
}

const mostRereads = 10;

/** Reads the feed in pages. Each page and the new position are saved together. */
async function readNewChanges(job: Job): Promise<SyncResult> {
  const { store, cloud, signal, batchSize } = job;
  const deviceId = (await store.deviceIds()).at(-1) ?? '';
  let resent = false;
  let rereads = 0;
  for (;;) {
    const place = await store.feedPlace();
    const answer = await cloud.readChanges(place, batchSize(), signal);
    if (answer.kind !== 'ok') {
      if (answer.kind !== 'refused' || answer.code !== 'feedChanged' || place.position === 0) return toResult(answer);
      // The cloud was restored from a backup. Reading again from the start is safe: nothing is added twice.
      await store.saveFeedPlace({ position: 0, mark: '' });
      const sent = await checkPreviousDevices(job);
      if (sent.kind !== 'upToDate') return sent;
      continue;
    }
    if (answer.body.nextPosition < place.position) return unknown('answerGoesBackwards');
    // The page shows records without the newest work of this device. That work goes first, and the page is read again.
    const [missing] = await store.entriesFrom(deviceId, answer.body.confirmedSequence + 1, 1);
    const resendFrom: number | null = missing && !resent ? missing.sequence : null;
    if (resendFrom !== null || !(await store.savePage(answer.body))) {
      if (rereads >= mostRereads) return unknown('tooManyChanges');
      rereads += 1;
      resent ||= resendFrom !== null;
      const sent = await (resendFrom === null ? sendEverything(job) : sendWaiting(job, deviceId, resendFrom));
      if (sent.kind !== 'upToDate') return sent;
      continue;
    }
    rereads = 0;
    if (answer.body.nextPosition > place.position) job.onProgress?.();
    if (!answer.body.hasMore) return readTheRest(job, answer.body.staffVersion);
    if (answer.body.nextPosition === place.position) return unknown('answerDoesNotMove');
  }
}

/** Sends the last entry of each earlier ID again. If the cloud lost older ones too, it asks for them. */
async function checkPreviousDevices(job: Job): Promise<SyncResult> {
  for (const deviceId of (await job.store.deviceIds()).slice(0, -1).reverse()) {
    const last = await job.store.lastSequence(deviceId);
    const sent = last === null ? null : await sendWaiting(job, deviceId, last);
    if (sent && sent.kind !== 'upToDate') return sent;
  }
  return { kind: 'upToDate' };
}

async function readTheRest(job: Job, staffVersion: string): Promise<SyncResult> {
  const staff = await readStaffIfNew(job, staffVersion);
  return staff.kind === 'upToDate' ? readPictures(job) : staff;
}

async function readStaffIfNew({ store, cloud, signal }: Job, staffVersion: string): Promise<SyncResult> {
  if (staffVersion === (await store.staffVersion())) return { kind: 'upToDate' };
  const answer = await cloud.readStaff(signal);
  if (answer.kind !== 'ok') return toResult(answer);
  await store.saveStaff(answer.body);
  return { kind: 'upToDate' };
}

/** Photos that another device added to the menu. */
async function readPictures({ store, cloud, signal }: Job): Promise<SyncResult> {
  for (const pictureId of await store.missingPictures()) {
    const answer = await cloud.readPicture(pictureId, signal);
    if (answer.kind === 'ok') await store.savePicture(pictureId, answer.body.image);
    else if (answer.kind !== 'refused' || answer.code !== 'pictureUnknown') return toResult(answer);
  }
  return { kind: 'upToDate' };
}

const unknown = (code: string): SyncResult => ({ kind: 'unknown', code, retryAfterSeconds: 0 });

function toResult(answer: Exclude<CloudAnswer<never>, { kind: 'ok' }>): SyncResult {
  const code = answer.kind === 'refused' ? answer.code : answer.reason;
  return { kind: answer.kind, code, retryAfterSeconds: answer.retryAfterSeconds };
}
