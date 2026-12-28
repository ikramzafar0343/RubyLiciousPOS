import { uuidPattern, type Paisa } from '@ruby/business-rules';
import { Type } from 'typebox';

/** Types made from a schema, with every part read-only. */
export type DeepReadonly<Value> = unknown extends Value
  ? Value
  : Value extends string | number | boolean | null | undefined
    ? Value
    : Value extends ReadonlyArray<infer Item>
      ? ReadonlyArray<DeepReadonly<Item>>
      : { readonly [Key in keyof Value]: DeepReadonly<Value[Key]> };

export const closed = { additionalProperties: false } as const;

export const uuid = Type.String({ pattern: uuidPattern.source });
export const uuidOrNull = Type.Unsafe<string | null>({ type: ['string', 'null'], pattern: uuidPattern.source });
export const utcTime = Type.String({ pattern: '^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}\\.\\d{3}Z$' });
export const dayDate = Type.String({ pattern: '^\\d{4}-\\d{2}-\\d{2}$' });
export const paisa = Type.Unsafe<Paisa>(Type.Integer({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER }));
export const paisaOrNull = Type.Unsafe<Paisa | null>({
  type: ['integer', 'null'],
  minimum: 0,
  maximum: Number.MAX_SAFE_INTEGER,
});
export const wholeNumber = Type.Integer({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER });

/** PostgreSQL cannot store an empty character (NUL) or half of an emoji, so no device may save them. */
const storable = '^[^\\u0000\\uD800-\\uDFFF]*$';
export const text = (maxLength: number) => Type.String({ minLength: 1, maxLength, pattern: storable });
export const textOrNull = (maxLength: number) =>
  Type.Unsafe<string | null>({ type: ['string', 'null'], minLength: 1, maxLength, pattern: storable });
export const oneOf = <const Values extends readonly string[]>(values: Values) =>
  Type.Unsafe<Values[number]>({ type: 'string', enum: [...values] });

/** A manager's yes for one action. The manager typed a PIN on the device. Null when no manager was needed. */
export const approvalSchema = Type.Union([Type.Object({ approvalId: uuid, approvedBy: uuid }, closed), Type.Null()]);
