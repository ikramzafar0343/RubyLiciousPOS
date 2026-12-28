import { orderStages } from '@ruby/business-rules';
import { Type, type Static } from 'typebox';
import {
  customerFields,
  orderLinesSchema,
  orderTypes,
  paymentSchema,
  refundSchema,
  totalsSchema,
} from './orderPayloads.ts';
import {
  closed,
  dayDate,
  oneOf,
  text,
  textOrNull,
  utcTime,
  uuid,
  wholeNumber,
  type DeepReadonly,
} from './schemaParts.ts';
import { menuItemFields, stockItemFields } from './shopPayloads.ts';

/** An order as it is in the cloud now, with every payment and refund it ever had. */
export const orderSnapshotSchema = Type.Object(
  {
    orderId: uuid,
    version: wholeNumber,
    deviceId: uuid,
    orderNumber: text(20),
    businessDate: dayDate,
    orderType: oneOf(orderTypes),
    stage: oneOf(orderStages),
    ...customerFields,
    lines: orderLinesSchema,
    totals: totalsSchema,
    isDeleted: Type.Boolean(),
    /** Why a person must look at this order, or null. */
    reviewReason: textOrNull(60),
    editedAt: Type.Union([utcTime, Type.Null()]),
    createdBy: uuid,
    createdAt: utcTime,
    payments: Type.Array(Type.Object({ ...paymentSchema.properties, takenBy: uuid, takenAt: utcTime }, closed)),
    refunds: Type.Array(Type.Object({ ...refundSchema.properties, givenBy: uuid, givenAt: utcTime }, closed)),
  },
  closed,
);

export const menuItemSnapshotSchema = Type.Object(
  { menuItemId: uuid, version: wholeNumber, ...menuItemFields },
  closed,
);
export const stockItemSnapshotSchema = Type.Object(
  { stockItemId: uuid, version: wholeNumber, ...stockItemFields },
  closed,
);
export const stockMovementSchema = Type.Object(
  { movementId: uuid, stockItemId: uuid, changeAmount: Type.Integer(), staffId: uuid, movedAt: utcTime },
  closed,
);

export type OrderSnapshot = DeepReadonly<Static<typeof orderSnapshotSchema>>;
export type MenuItemSnapshot = DeepReadonly<Static<typeof menuItemSnapshotSchema>>;
export type StockItemSnapshot = DeepReadonly<Static<typeof stockItemSnapshotSchema>>;
export type StockMovementFact = DeepReadonly<Static<typeof stockMovementSchema>>;
