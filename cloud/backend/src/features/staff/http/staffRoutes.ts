import {
  phonePaths,
  phoneStaffListSchema,
  problemSchema,
  staffChangeRequestSchema,
  staffChangeResponseSchema,
  staffListSchema,
  staffPaths,
  type StaffChangeRequest,
} from '@ruby/contracts';
import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { noQuery } from '../../../platform/noQuery.ts';
import type { Admission, RequestLimits } from '../../devices/admitDevice.ts';
import { changeStaff, listPhoneStaff, listStaff } from '../application/changeStaff.ts';

export function registerStaffRoutes(
  app: FastifyInstance,
  pool: Pool,
  { admit, deviceOf }: Admission,
  limits: RequestLimits,
): void {
  app.get(
    staffPaths.staff,
    {
      onRequest: admit('read', limits.readsPerDevice),
      schema: { querystring: noQuery, response: { 200: staffListSchema, default: problemSchema } },
    },
    (request) => listStaff(pool, deviceOf(request)),
  );
  app.get(
    phonePaths.staff,
    {
      onRequest: admit('read', limits.readsPerDevice),
      schema: { querystring: noQuery, response: { 200: phoneStaffListSchema, default: problemSchema } },
    },
    (request) => listPhoneStaff(pool, deviceOf(request)),
  );
  app.post<{ Body: StaffChangeRequest }>(
    staffPaths.changes,
    {
      onRequest: admit('manager', limits.managerActionsPerDevice),
      handlerTimeout: 8_000,
      schema: {
        querystring: noQuery,
        body: staffChangeRequestSchema,
        response: { 200: staffChangeResponseSchema, default: problemSchema },
      },
    },
    (request) => changeStaff(pool, deviceOf(request), request.body),
  );
}
