import type { ChangesResponse, SendEntriesResponse, SyncEntry } from '@ruby/contracts';

export type Awaitable<Value> = Value | Promise<Value>;

/** The last change read from the cloud, and the cloud's mark for it. */
export interface FeedPlace {
  readonly position: number;
  readonly mark: string;
}

/** The part of a device's own database that sync uses. Each function that saves is one whole transaction. */
export interface SyncStore<StaffList> {
  /** Every ID this device ever had, the oldest first. The last one is the present ID. */
  deviceIds(): Awaitable<readonly string[]>;
  /** The oldest entries that the cloud has not confirmed, in order. */
  waitingEntries(deviceId: string, limit: number): Awaitable<readonly SyncEntry[]>;
  /** Entries from one number on, confirmed or not, for when the cloud asks for an earlier one. */
  entriesFrom(deviceId: string, sequence: number, limit: number): Awaitable<readonly SyncEntry[]>;
  /** The number of the last entry made under one ID, or null if there is none. */
  lastSequence(deviceId: string): Awaitable<number | null>;
  saveAnswer(answer: SendEntriesResponse): Awaitable<void>;
  feedPlace(): Awaitable<FeedPlace>;
  saveFeedPlace(place: FeedPlace): Awaitable<void>;
  /**
   * Saves one page and its place in the feed together. Returns false and saves nothing while an entry of this
   * device about one of its records has not reached the cloud (SYN-12). Both must happen in one transaction.
   */
  savePage(page: ChangesResponse): Awaitable<boolean>;
  staffVersion(): Awaitable<string>;
  saveStaff(list: StaffList): Awaitable<void>;
  /** Photos on the menu that this device does not have yet. */
  missingPictures(): Awaitable<readonly string[]>;
  savePicture(pictureId: string, base64: string): Awaitable<void>;
  saveSuccess(): Awaitable<void>;
}
