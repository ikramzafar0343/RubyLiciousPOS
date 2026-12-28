import {
  blockRequestSchema,
  blockResponseSchema,
  deviceListSchema,
  devicePaths,
  problemSchema,
  restoredDeviceSchema,
  setupCodeRequestSchema,
  setupCodeResponseSchema,
  setupRequestSchema,
  setupResponseSchema,
  type BlockRequest,
  type RestoredDevice,
  type SetupCodeRequest,
  type SetupRequest,
} from '@ruby/contracts';
import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { noQuery } from '../../../platform/noQuery.ts';
import { addressBucket, countRequest } from '../../../platform/requestLimiter.ts';
import type { Admission, RequestLimits } from '../admitDevice.ts';
import { blockOtherDevice, listDevices, makeSetupCode } from '../application/manageDevices.ts';
import { replaceOwnDevice } from '../application/restoreDevice.ts';
import { setUpDevice } from '../application/setUpDevice.ts';

export function registerDeviceRoutes(
  app: FastifyInstance,
  pool: Pool,
  { admit, deviceOf }: Admission,
  limits: RequestLimits,
): void {
  const byManager = { onRequest: admit('manager', limits.managerActionsPerDevice), handlerTimeout: 8_000 };

  app.post<{ Body: SetupRequest }>(
    devicePaths.setup,
    {
      onRequest: (request) => countRequest(pool, `setup-${addressBucket(request.ip)}`, limits.setupsPerAddress),
      handlerTimeout: 8_000,
      schema: {
        querystring: noQuery,
        body: setupRequestSchema,
        response: { 200: setupResponseSchema, default: problemSchema },
      },
    },
    (request) => setUpDevice(pool, 'counter', request.body, new Date()),
  );
  app.post<{ Body: RestoredDevice }>(
    devicePaths.replace,
    {
      onRequest: admit('replace', limits.managerActionsPerDevice),
      handlerTimeout: 8_000,
      schema: {
        querystring: noQuery,
        body: restoredDeviceSchema,
        response: { 200: setupResponseSchema, default: problemSchema },
      },
    },
    (request) => replaceOwnDevice(pool, deviceOf(request), request.body),
  );
  app.post<{ Body: SetupCodeRequest }>(
    devicePaths.setupCodes,
    {
      ...byManager,
      schema: {
        querystring: noQuery,
        body: setupCodeRequestSchema,
        response: { 200: setupCodeResponseSchema, default: problemSchema },
      },
    },
    (request) => makeSetupCode(pool, deviceOf(request), request.body),
  );
  app.post<{ Body: BlockRequest }>(
    devicePaths.block,
    {
      ...byManager,
      schema: {
        querystring: noQuery,
        body: blockRequestSchema,
        response: { 200: blockResponseSchema, default: problemSchema },
      },
    },
    (request) => blockOtherDevice(pool, deviceOf(request), request.body),
  );
  app.get(
    devicePaths.devices,
    {
      onRequest: admit('read', limits.readsPerDevice),
      schema: { querystring: noQuery, response: { 200: deviceListSchema, default: problemSchema } },
    },
    (request) => listDevices(pool, deviceOf(request)),
  );
}
