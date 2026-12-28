import { Type, type Static } from 'typebox';
import { closed, text, uuid, type DeepReadonly } from './schemaParts.ts';
import { maximumStaff, savedPinSchema, staffRole, staffVersionSchema } from './staffApi.ts';

/** Only for phones. They keep their login in a cookie that the page itself cannot read (PWA-26). */
export const phonePaths = {
  login: '/api/v1/phones/login',
  setup: '/api/v1/phones/setup',
  staff: '/api/v1/phones/staff',
} as const;

/** docs/rules/09, SEC-07. The hash that a browser can make itself: PBKDF2 with HMAC and SHA-256. */
export const phonePinHashSettings = { rounds: 600_000, hashBytes: 32, saltBytes: 16 } as const;

/**
 * Gives this browser a login, or renews the one it has. With `isNew` an old login is replaced. The login
 * opens nothing until a setup code has turned it into a device.
 */
export const phoneLoginRequestSchema = Type.Object({ isNew: Type.Boolean() }, closed);
export const phoneLoginResponseSchema = Type.Object({ status: Type.Literal('ready') }, closed);

/** The same request again gives the same phone, if the answer was lost. */
export const phoneSetupRequestSchema = Type.Object({ code: Type.String({ pattern: '^[0-9A-Z]{10}$' }) }, closed);

const phoneStaffMemberSchema = Type.Object(
  {
    staffId: uuid,
    name: text(60),
    role: staffRole,
    isActive: Type.Boolean(),
    /** Null when this person has no PIN for phones yet. */
    phonePin: Type.Union([savedPinSchema, Type.Null()]),
  },
  closed,
);
export const phoneStaffListSchema = Type.Object(
  { staffVersion: staffVersionSchema, staff: Type.Array(phoneStaffMemberSchema, { maxItems: maximumStaff }) },
  closed,
);

export type PhoneLoginRequest = DeepReadonly<Static<typeof phoneLoginRequestSchema>>;
export type PhoneLoginResponse = DeepReadonly<Static<typeof phoneLoginResponseSchema>>;
export type PhoneSetupRequest = DeepReadonly<Static<typeof phoneSetupRequestSchema>>;
export type PhoneStaffMember = DeepReadonly<Static<typeof phoneStaffMemberSchema>>;
export type PhoneStaffList = DeepReadonly<Static<typeof phoneStaffListSchema>>;
