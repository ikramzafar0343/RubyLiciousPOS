import type { FastifyRequest } from 'fastify';
import type { Pool } from 'pg';
import { addressBucket, countRequest } from '../../platform/requestLimiter.ts';
import { identifyDevice, type VerifiedDevice } from './identifyDevice.ts';

/** Requests allowed in one minute. */
export interface RequestLimits {
  readonly perAddress: number;
  readonly sendsPerDevice: number;
  readonly readsPerDevice: number;
  /** Requests that carry a manager's PIN, which is slow to check. */
  readonly managerActionsPerDevice: number;
  /** Tries of a setup code from one address. */
  readonly setupsPerAddress: number;
}

export interface Admission {
  /** Runs before the body is read, so an unknown caller costs almost nothing. */
  readonly admit: (action: string, limit: number) => (request: FastifyRequest) => Promise<void>;
  readonly deviceOf: (request: FastifyRequest) => VerifiedDevice;
}

/** Lets a request in only after counting it and proving which device sent it. */
export function createAdmission(pool: Pool, limits: RequestLimits): Admission {
  const devices = new WeakMap<FastifyRequest, VerifiedDevice>();
  return {
    admit: (action, limit) => async (request) => {
      await countRequest(pool, addressBucket(request.ip), limits.perAddress);
      const device = await identifyDevice(pool, request.headers.authorization);
      await countRequest(pool, `${action}:${device.deviceId}`, limit);
      devices.set(request, device);
    },
    deviceOf: (request) => {
      const device = devices.get(request);
      if (!device) throw new Error('A route ran without checking the device');
      return device;
    },
  };
}
