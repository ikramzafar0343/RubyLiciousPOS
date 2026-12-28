import { Type, type Static } from 'typebox';
import { closed, oneOf, text, textOrNull, utcTime, uuid, wholeNumber, type DeepReadonly } from './schemaParts.ts';
import { menuPictureAddedPayloadSchema } from './shopPayloads.ts';
import {
  menuItemSnapshotSchema,
  orderSnapshotSchema,
  stockItemSnapshotSchema,
  stockMovementSchema,
} from './snapshots.ts';
import { receivedEntrySchema } from './syncEntry.ts';
import { staffVersionSchema } from './staffApi.ts';

export const syncPaths = {
  entries: '/api/v1/sync/entries',
  changes: '/api/v1/sync/changes',
  pictures: '/api/v1/sync/pictures',
} as const;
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

const changeSchema = Type.Object({ position: wholeNumber, mutationId: uuid, kind: text(40), recordId: uuid }, closed);

/**
 * The next facts of the feed, and how the things they are about look now. A device saves these pictures instead
 * of working conflicts out itself, so all devices always end with the same data.
 */
export const changesResponseSchema = Type.Object(
  {
    changes: Type.Array(changeSchema, { maxItems: maximumEntriesPerRequest }),
    orders: Type.Array(orderSnapshotSchema, { maxItems: maximumEntriesPerRequest }),
    menuItems: Type.Array(menuItemSnapshotSchema, { maxItems: maximumEntriesPerRequest }),
    stockItems: Type.Array(stockItemSnapshotSchema, { maxItems: maximumEntriesPerRequest }),
    stockMovements: Type.Array(stockMovementSchema, { maxItems: maximumEntriesPerRequest }),
    /** Everyone named above, also people who have left. */
    people: Type.Array(Type.Object({ staffId: uuid, name: text(60), role: oneOf(['cashier', 'manager']) }, closed)),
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

export const pictureResponseSchema = Type.Object(menuPictureAddedPayloadSchema.properties, closed);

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
export type PictureResponse = DeepReadonly<Static<typeof pictureResponseSchema>>;
export type Problem = DeepReadonly<Static<typeof problemSchema>>;
