import { Type, type Static } from 'typebox';
import { orderChangedPayloadSchema, orderCreatedPayloadSchema } from './orderPayloads.ts';
import { closed, utcTime, uuid, type DeepReadonly } from './schemaParts.ts';
import {
  cashMovedPayloadSchema,
  menuItemSavedPayloadSchema,
  menuPictureAddedPayloadSchema,
  shiftClosedPayloadSchema,
  shiftStartedPayloadSchema,
  stockItemSavedPayloadSchema,
  stockMovedPayloadSchema,
} from './shopPayloads.ts';

/** Raised when a payload changes shape. The cloud accepts the previous two app versions. */
export const syncSchemaVersion = 2;

/** Every kind of fact a device can send, with the shape of its content. */
export const payloadSchemas = {
  orderCreated: orderCreatedPayloadSchema,
  orderChanged: orderChangedPayloadSchema,
  shiftStarted: shiftStartedPayloadSchema,
  cashMoved: cashMovedPayloadSchema,
  shiftClosed: shiftClosedPayloadSchema,
  menuItemSaved: menuItemSavedPayloadSchema,
  menuPictureAdded: menuPictureAddedPayloadSchema,
  stockItemSaved: stockItemSavedPayloadSchema,
  stockMoved: stockMovedPayloadSchema,
} as const;
export type EntryKind = keyof typeof payloadSchemas;
export type EntryPayloads = { readonly [Kind in EntryKind]: DeepReadonly<Static<(typeof payloadSchemas)[Kind]>> };

export const isEntryKind = (kind: string): kind is EntryKind => Object.hasOwn(payloadSchemas, kind);

/** Everything about an entry except what is inside its payload. */
const envelope = {
  mutationId: uuid,
  deviceId: uuid,
  /** Unbroken per device, starting at 1. */
  sequence: Type.Integer({ minimum: 1, maximum: Number.MAX_SAFE_INTEGER }),
  schemaVersion: Type.Integer({ minimum: 1, maximum: 1_000 }),
  /** The order, shift, menu item, picture or stock item that this is about. */
  recordId: uuid,
  staffId: uuid,
  /** Device time. Information only, never used to settle a conflict. */
  occurredAt: utcTime,
};

/**
 * What the cloud accepts at its door. The payload is checked after that, so a payload the cloud
 * cannot use is kept for review instead of being refused and blocking the device for ever.
 */
export const receivedEntrySchema = Type.Object(
  {
    ...envelope,
    kind: Type.String({ pattern: '^[a-zA-Z]{1,40}$' }),
    payload: Type.Record(Type.String(), Type.Unknown()),
  },
  closed,
);

/** The full shape of one kind of entry. A device checks it before it saves the entry. */
export const syncEntrySchemaOf = (kind: EntryKind) =>
  Type.Object({ ...envelope, kind: Type.Literal(kind), payload: payloadSchemas[kind] }, closed);

export type ReceivedEntry = DeepReadonly<Static<typeof receivedEntrySchema>>;
type Envelope = Omit<ReceivedEntry, 'kind' | 'payload'>;
export type SyncEntryOf<Kind extends EntryKind> = Envelope & {
  readonly kind: Kind;
  readonly payload: EntryPayloads[Kind];
};
/** One fact sent from a device to the cloud. It never changes after it is saved. */
export type SyncEntry = { [Kind in EntryKind]: SyncEntryOf<Kind> }[EntryKind];
