import { maximumOrderLines, orderStages } from '@ruby/business-rules';
import { Type, type Static } from 'typebox';
import {
  approvalSchema,
  closed,
  dayDate,
  oneOf,
  paisa,
  paisaOrNull,
  text,
  textOrNull,
  uuid,
  uuidOrNull,
  wholeNumber,
  type DeepReadonly,
} from './schemaParts.ts';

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
export const orderLinesSchema = Type.Array(orderLineSchema, { minItems: 1, maxItems: maximumOrderLines });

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
export const refundSchema = Type.Object({ refundId: uuid, amountPaisa: paisa }, closed);

export const totalsSchema = Type.Object(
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
    lines: orderLinesSchema,
    totals: totalsSchema,
    payment: Type.Union([paymentSchema, Type.Null()]),
    /** The shift that took the money. Missing in entries of version 1. */
    shiftId: Type.Optional(uuidOrNull),
  },
  closed,
);

/** `reviewed` means a manager looked at an order in "Needs review" and found it right. */
export const orderChangeKinds = ['stageMoved', 'edited', 'paid', 'deleted', 'reviewed'] as const;
export type OrderChangeKind = (typeof orderChangeKinds)[number];

const orderDetailsSchema = Type.Object(
  {
    orderType: oneOf(orderTypes),
    tableName: customerFields.tableName,
    customerPhone: customerFields.customerPhone,
    deliveryAddress: customerFields.deliveryAddress,
    lines: orderLinesSchema,
    totals: totalsSchema,
  },
  closed,
);

/** One change to a saved order. Parts that did not change are null, so two devices rarely disagree. */
export const orderChangedPayloadSchema = Type.Object(
  {
    /** The cloud's version of the order that this device had when the person made the change. */
    seenVersion: wholeNumber,
    change: oneOf(orderChangeKinds),
    /** The permission that the device checked. The cloud checks it again. */
    action: oneOf(['createOrder', 'takePayment', 'editUnpaidOrder', 'changePaidOrder', 'cancelOrder', 'refund']),
    stage: Type.Union([oneOf(orderStages), Type.Null()]),
    details: Type.Union([orderDetailsSchema, Type.Null()]),
    payment: Type.Union([paymentSchema, Type.Null()]),
    refund: Type.Union([refundSchema, Type.Null()]),
    isDeleted: Type.Boolean(),
    reason: textOrNull(100),
    approval: approvalSchema,
    shiftId: uuidOrNull,
  },
  closed,
);

export type OrderLinePayload = DeepReadonly<Static<typeof orderLineSchema>>;
export type PaymentPayload = DeepReadonly<Static<typeof paymentSchema>>;
export type RefundPayload = DeepReadonly<Static<typeof refundSchema>>;
export type OrderCreatedPayload = DeepReadonly<Static<typeof orderCreatedPayloadSchema>>;
export type OrderChangedPayload = DeepReadonly<Static<typeof orderChangedPayloadSchema>>;
export type OrderDetailsPayload = DeepReadonly<Static<typeof orderDetailsSchema>>;
