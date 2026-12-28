import { maximumOrderLines, orderStages } from '@ruby/business-rules';
import { Type, type Static } from 'typebox';
import {
  closed,
  dayDate,
  oneOf,
  paisa,
  paisaOrNull,
  text,
  textOrNull,
  utcTime,
  uuid,
  type DeepReadonly,
} from './schemaParts.ts';

/** Raised when a payload changes shape. The cloud accepts the previous two app versions. */
export const syncSchemaVersion = 1;

export const orderTypes = ['dine_in', 'takeaway', 'delivery'] as const;
const paymentMethods = ['cash', 'card', 'wallet', 'bank_transfer'] as const;
export type OrderType = (typeof orderTypes)[number];
export type PaymentMethod = (typeof paymentMethods)[number];

export const orderLineSchema = Type.Object(
  {
    lineId: uuid,
    menuItemId: uuid,
    itemName: text(120),
    sizeName: textOrNull(40),
    unitPricePaisa: paisa,
    quantity: Type.Integer({ minimum: 1, maximum: 999 }),
    discountPaisa: paisa,
    note: textOrNull(200),
  },
  closed,
);

export const paymentSchema = Type.Object(
  {
    paymentId: uuid,
    method: oneOf(paymentMethods),
    amountPaisa: paisa,
    /** Cash handed over, before change. Null for other methods. */
    tenderedPaisa: paisaOrNull,
    reference: textOrNull(60),
  },
  closed,
);

const totalsSchema = Type.Object(
  { linesPaisa: paisa, discountPaisa: paisa, chargesPaisa: paisa, taxPaisa: paisa, totalPaisa: paisa },
  closed,
);

export const customerFields = {
  tableName: textOrNull(20),
  customerName: textOrNull(80),
  customerPhone: textOrNull(20),
  deliveryAddress: textOrNull(300),
};

export const orderCreatedPayloadSchema = Type.Object(
  {
    orderNumber: text(20),
    businessDate: dayDate,
    orderType: oneOf(orderTypes),
    stage: oneOf(orderStages),
    ...customerFields,
    lines: Type.Array(orderLineSchema, { minItems: 1, maxItems: maximumOrderLines }),
    totals: totalsSchema,
    payment: Type.Union([paymentSchema, Type.Null()]),
  },
  closed,
);

/** Everything about an entry except what is inside its payload. */
const envelope = {
  mutationId: uuid,
  deviceId: uuid,
  /** Unbroken per device, starting at 1. */
  sequence: Type.Integer({ minimum: 1, maximum: Number.MAX_SAFE_INTEGER }),
  schemaVersion: Type.Integer({ minimum: 1, maximum: 1_000 }),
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

/** One fact sent from a device to the cloud. It never changes after it is saved. */
export const syncEntrySchema = Type.Object(
  { ...envelope, kind: Type.Literal('orderCreated'), payload: orderCreatedPayloadSchema },
  closed,
);

export type OrderLinePayload = DeepReadonly<Static<typeof orderLineSchema>>;
export type PaymentPayload = DeepReadonly<Static<typeof paymentSchema>>;
export type OrderCreatedPayload = DeepReadonly<Static<typeof orderCreatedPayloadSchema>>;
export type SyncEntry = DeepReadonly<Static<typeof syncEntrySchema>>;
export type ReceivedEntry = DeepReadonly<Static<typeof receivedEntrySchema>>;
