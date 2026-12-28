import { Type, type Static } from 'typebox';
import { closed, oneOf, text, uuid, type DeepReadonly } from './schemaParts.ts';

export const staffPaths = { staff: '/api/v1/staff', changes: '/api/v1/staff/changes' } as const;
export const maximumStaff = 100;

/** docs/rules/09, SEC-07. A saved PIN is `scrypt(pin, salt)` with exactly these settings. */
export const pinHashSettings = {
  cost: 2 ** 17,
  blockSize: 8,
  parallelization: 1,
  hashBytes: 32,
  saltBytes: 16,
} as const;

/** Names one exact staff list. Empty before the first change. */
export const staffVersionSchema = Type.String({ pattern: '^([0-9a-f]{64})?$' });

const role = oneOf(['cashier', 'manager']);
const pinSchema = Type.Object(
  { salt: Type.String({ pattern: '^[0-9a-f]{32}$' }), hash: Type.String({ pattern: '^[0-9a-f]{64}$' }) },
  closed,
);
export const staffMemberSchema = Type.Object(
  {
    staffId: uuid,
    name: text(60),
    role,
    isActive: Type.Boolean(),
    /** Null when this person has no PIN and so cannot sign in. */
    pin: Type.Union([pinSchema, Type.Null()]),
  },
  closed,
);

export const staffListSchema = Type.Object(
  { staffVersion: staffVersionSchema, staff: Type.Array(staffMemberSchema, { maxItems: maximumStaff }) },
  closed,
);

/** A manager's proof for one request. The cloud checks it and never stores or logs it. */
export const managerProofSchema = Type.Object(
  { staffId: uuid, pin: Type.String({ pattern: '^[0-9]{4,12}$' }) },
  closed,
);

export const staffChangeRequestSchema = Type.Object(
  {
    mutationId: uuid,
    /** Null only while the restaurant has no manager, for the first start. */
    manager: Type.Union([managerProofSchema, Type.Null()]),
    /** The list this change was made on. A newer list in the cloud refuses the change. */
    baseVersion: staffVersionSchema,
    /** A null `pin` keeps the present one. */
    staff: staffMemberSchema,
  },
  closed,
);
export const staffChangeResponseSchema = Type.Object({ staffVersion: staffVersionSchema }, closed);

export type SavedPin = DeepReadonly<Static<typeof pinSchema>>;
export type StaffMember = DeepReadonly<Static<typeof staffMemberSchema>>;
export type StaffList = DeepReadonly<Static<typeof staffListSchema>>;
export type ManagerProof = DeepReadonly<Static<typeof managerProofSchema>>;
export type StaffChangeRequest = DeepReadonly<Static<typeof staffChangeRequestSchema>>;
export type StaffChangeResponse = DeepReadonly<Static<typeof staffChangeResponseSchema>>;
