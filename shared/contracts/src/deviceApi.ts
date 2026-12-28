import { Type, type Static } from 'typebox';
import { closed, oneOf, text, textOrNull, uuid, type DeepReadonly } from './schemaParts.ts';
import { changedStaffSchema, managerProofSchema, maximumStaff } from './staffApi.ts';

export const devicePaths = {
  setup: '/api/v1/devices/setup',
  setupCodes: '/api/v1/devices/setup-codes',
  devices: '/api/v1/devices',
  block: '/api/v1/devices/block',
  replace: '/api/v1/devices/replace',
} as const;
export const maximumDevices = 100;

const sha256 = Type.String({ pattern: '^[0-9a-f]{64}$' });
const deviceKind = oneOf(['counter', 'phone']);
const numberSeries = Type.String({ pattern: '^[A-Z][1-9][0-9]{0,2}$' });

/**
 * The ID and series that a PC chose itself, and the ones it had before a backup was put back (SYN-21). A PC
 * that started without a cloud may have none before.
 */
const restoredIdentity = {
  deviceId: uuid,
  numberSeries,
  previous: Type.Array(Type.Object({ deviceId: uuid, numberSeries }, closed), { maxItems: 50 }),
};
/** Sent with the old login of the same PC. */
export const restoredDeviceSchema = Type.Object({ ...restoredIdentity, credentialHash: sha256 }, closed);

/**
 * The new device makes its own login and sends only the hash. If the answer is lost, sending the same
 * request again gives the same device.
 */
export const setupRequestSchema = Type.Object(
  {
    code: Type.String({ pattern: '^[0-9A-Z]{10}$' }),
    credentialHash: sha256,
    restored: Type.Optional(Type.Object(restoredIdentity, closed)),
    /** The people of a PC that worked without a cloud until now. Only for a restaurant that has none yet. */
    staff: Type.Optional(Type.Array(changedStaffSchema, { minItems: 1, maxItems: maximumStaff })),
  },
  closed,
);
export const setupResponseSchema = Type.Object(
  {
    restaurantName: text(80),
    deviceId: uuid,
    numberSeries,
    dayEndMinutes: Type.Integer({ minimum: 0, maximum: 719 }),
  },
  closed,
);

/** The asking device makes the code and shows it to the manager. Only its hash is sent and stored. */
export const setupCodeRequestSchema = Type.Object(
  { codeHash: sha256, kind: deviceKind, deviceName: text(60), manager: managerProofSchema },
  closed,
);
export const setupCodeResponseSchema = Type.Object({ expiresAt: Type.String() }, closed);

export const blockRequestSchema = Type.Object({ deviceId: uuid, manager: managerProofSchema }, closed);
export const blockResponseSchema = Type.Object({ status: Type.Literal('blocked') }, closed);

export const deviceListSchema = Type.Object(
  {
    devices: Type.Array(
      Type.Object(
        {
          deviceId: uuid,
          name: text(60),
          numberSeries: text(4),
          status: oneOf(['active', 'blocked', 'replaced']),
          lastSeenAt: textOrNull(30),
        },
        closed,
      ),
      { maxItems: maximumDevices },
    ),
  },
  closed,
);

export type DeviceKind = Static<typeof deviceKind>;
export type RestoredDevice = DeepReadonly<Static<typeof restoredDeviceSchema>>;
export type SetupRequest = DeepReadonly<Static<typeof setupRequestSchema>>;
export type SetupResponse = DeepReadonly<Static<typeof setupResponseSchema>>;
export type SetupCodeRequest = DeepReadonly<Static<typeof setupCodeRequestSchema>>;
export type SetupCodeResponse = DeepReadonly<Static<typeof setupCodeResponseSchema>>;
export type BlockRequest = DeepReadonly<Static<typeof blockRequestSchema>>;
export type BlockResponse = DeepReadonly<Static<typeof blockResponseSchema>>;
export type DeviceList = DeepReadonly<Static<typeof deviceListSchema>>;
