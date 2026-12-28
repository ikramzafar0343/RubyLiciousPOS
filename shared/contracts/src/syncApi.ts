import { Type, type Static } from 'typebox';
import { closed, oneOf, text, textOrNull, utcTime, uuid, wholeNumber, type DeepReadonly } from './schemaParts.ts';
import { receivedEntrySchema, syncEntrySchema } from './syncEntry.ts';
import { staffVersionSchema } from './staffApi.ts';

export const syncPaths = { entries: '/api/v1/sync/entries', changes: '/api/v1/sync/changes' } as const;
export const maximumEntriesPerRequest = 50;
export const maximumRequestBytes = 256 * 1024;

export const sendEntriesRequestSchema = Type.Object(
  {
    /** The device clock now, so that a wrong clock can be reported. */
    deviceTime: utcTime,
    entries: Type.Array(receivedEntrySchema, { minItems: 1, maxItems: maximumEntriesPerRequest }),
  },
  closed,
);

/** Stands for the whole feed up to one place. Empty at the start. */
export const feedMarkPattern = '^([0-9a-f]{64})?$';

/** `needsReview` means stored safely in the cloud, but a manager must look at it. */
const entryOutcome = oneOf(['applied', 'needsReview']);

const entryResultSchema = Type.Object(
  { mutationId: uuid, sequence: wholeNumber, outcome: entryOutcome, reviewReason: textOrNull(60) },
  closed,
);

export const sendEntriesResponseSchema = Type.Object(
  {
    results: Type.Array(entryResultSchema, { maxItems: maximumEntriesPerRequest }),
    /** Every entry of this device up to this number is safely stored. */
    confirmedSequence: wholeNumber,
    /** Device clock minus cloud clock. */
    clockDifferenceSeconds: Type.Integer(),
  },
  closed,
);

const changeSchema = Type.Object(
  {
    position: wholeNumber,
    entry: syncEntrySchema,
    staff: Type.Object({ name: text(60), role: oneOf(['cashier', 'manager']) }, closed),
  },
  closed,
);

export const changesResponseSchema = Type.Object(
  {
    changes: Type.Array(changeSchema, { maxItems: maximumEntriesPerRequest }),
    nextPosition: wholeNumber,
    /** Sent back with `nextPosition`, so the cloud can tell whether this device read the same feed. */
    nextMark: Type.String({ pattern: feedMarkPattern }),
    hasMore: Type.Boolean(),
    confirmedSequence: wholeNumber,
    /** When this is new to the device, it downloads the staff list. */
    staffVersion: staffVersionSchema,
  },
  closed,
);

/** RFC 9457 problem details. `code` is stable and safe to compare. */
export const problemSchema = Type.Object(
  {
    type: Type.String(),
    title: Type.String(),
    status: Type.Integer(),
    code: Type.String(),
    requestId: Type.String(),
    /** With `sequenceGap`: the entry number the cloud needs next. */
    expectedSequence: Type.Optional(wholeNumber),
  },
  closed,
);

export type EntryOutcome = Static<typeof entryOutcome>;
export type EntryResult = DeepReadonly<Static<typeof entryResultSchema>>;
export type SendEntriesRequest = DeepReadonly<Static<typeof sendEntriesRequestSchema>>;
export type SendEntriesResponse = DeepReadonly<Static<typeof sendEntriesResponseSchema>>;
export type SyncChange = DeepReadonly<Static<typeof changeSchema>>;
export type ChangesResponse = DeepReadonly<Static<typeof changesResponseSchema>>;
export type Problem = DeepReadonly<Static<typeof problemSchema>>;
