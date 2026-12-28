import { maximumStockAmount, sizeSets } from '@ruby/business-rules';
import { Type, type Static } from 'typebox';
import {
  approvalSchema,
  closed,
  oneOf,
  paisa,
  paisaOrNull,
  text,
  uuid,
  wholeNumber,
  type DeepReadonly,
} from './schemaParts.ts';

export const shiftStartedPayloadSchema = Type.Object({ openingPaisa: paisa }, closed);

export const cashMovedPayloadSchema = Type.Object(
  {
    movementId: uuid,
    direction: oneOf(['in', 'out']),
    amountPaisa: paisa,
    reason: text(60),
    approval: approvalSchema,
  },
  closed,
);

export const shiftClosedPayloadSchema = Type.Object(
  {
    countedPaisa: paisa,
    /** Below zero when more was given back than was in the drawer. */
    expectedPaisa: Type.Integer({ minimum: Number.MIN_SAFE_INTEGER, maximum: Number.MAX_SAFE_INTEGER }),
  },
  closed,
);

/** What a menu item is. The place on the menu is not part of it: a new item goes to the front everywhere. */
export const menuItemFields = {
  category: text(40),
  heading: text(40),
  name: text(60),
  /** A picture that comes with the app, such as zinger, or the ID of a saved photo. */
  picture: text(36),
  sizeSet: oneOf(sizeSets),
  sauces: Type.Array(text(40), { maxItems: 20 }),
  isOnSale: Type.Boolean(),
  prices: Type.Array(paisaOrNull, { minItems: 1, maxItems: 5 }),
  isRemoved: Type.Boolean(),
};
export const menuItemSavedPayloadSchema = Type.Object({ seenVersion: wholeNumber, ...menuItemFields }, closed);

export const maximumPictureBytes = 40 * 1024;
export const menuPictureAddedPayloadSchema = Type.Object(
  {
    /** A WebP picture as base64. */
    image: Type.String({ pattern: '^[A-Za-z0-9+/]+={0,2}$', maxLength: Math.ceil(maximumPictureBytes / 3) * 4 }),
  },
  closed,
);

export const stockItemFields = {
  name: text(40),
  unit: text(12),
  /** Whole thousandths of the unit, as all stock amounts. */
  reorderBelow: Type.Integer({ minimum: 0, maximum: maximumStockAmount }),
  isRemoved: Type.Boolean(),
};
export const stockItemSavedPayloadSchema = Type.Object(
  { seenVersion: wholeNumber, ...stockItemFields, approval: approvalSchema },
  closed,
);
/** Always the difference, never the new amount, so counts from two devices both stay true (SYN-03). */
export const stockMovedPayloadSchema = Type.Object(
  {
    movementId: uuid,
    changeAmount: Type.Integer({ minimum: -maximumStockAmount * 2, maximum: maximumStockAmount * 2 }),
    approval: approvalSchema,
  },
  closed,
);

export type ShiftStartedPayload = DeepReadonly<Static<typeof shiftStartedPayloadSchema>>;
export type CashMovedPayload = DeepReadonly<Static<typeof cashMovedPayloadSchema>>;
export type ShiftClosedPayload = DeepReadonly<Static<typeof shiftClosedPayloadSchema>>;
export type MenuItemSavedPayload = DeepReadonly<Static<typeof menuItemSavedPayloadSchema>>;
export type MenuPictureAddedPayload = DeepReadonly<Static<typeof menuPictureAddedPayloadSchema>>;
export type StockItemSavedPayload = DeepReadonly<Static<typeof stockItemSavedPayloadSchema>>;
export type StockMovedPayload = DeepReadonly<Static<typeof stockMovedPayloadSchema>>;
