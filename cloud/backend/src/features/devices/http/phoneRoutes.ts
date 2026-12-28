import { createHash } from 'node:crypto';
import {
  phoneLoginRequestSchema,
  phoneLoginResponseSchema,
  phonePaths,
  phoneSetupRequestSchema,
  problemSchema,
  setupResponseSchema,
  type PhoneLoginRequest,
  type PhoneSetupRequest,
} from '@ruby/contracts';
import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { noQuery } from '../../../platform/noQuery.ts';
import { ApiProblem } from '../../../platform/problem.ts';
import { addressBucket, countRequest } from '../../../platform/requestLimiter.ts';
import type { RequestLimits } from '../admitDevice.ts';
import { setUpDevice } from '../application/setUpDevice.ts';
import { newCredential, phoneCookie, readPhoneCredential, requireOwnPage } from '../phoneCookie.ts';

/**
 * A phone is set up in two steps: first the browser gets a login, then the code turns that login into a
 * device. If the second answer is lost, the browser still has the login and asks again.
 */
export function registerPhoneRoutes(app: FastifyInstance, pool: Pool, limits: RequestLimits): void {
  app.post<{ Body: PhoneLoginRequest }>(
    phonePaths.login,
    {
      onRequest: async (request) => {
        requireOwnPage(request.headers);
        await countRequest(pool, addressBucket(request.ip), limits.perAddress);
      },
      schema: {
        querystring: noQuery,
        body: phoneLoginRequestSchema,
        response: { 200: phoneLoginResponseSchema, default: problemSchema },
      },
    },
    async (request, reply) => {
      const present = request.body.isNew ? undefined : readPhoneCredential(request.headers);
      reply.header('set-cookie', phoneCookie(present ?? newCredential()));
      return { status: 'ready' as const };
    },
  );
  app.post<{ Body: PhoneSetupRequest }>(
    phonePaths.setup,
    {
      onRequest: async (request) => {
        requireOwnPage(request.headers);
        await countRequest(pool, `setup-${addressBucket(request.ip)}`, limits.setupsPerAddress);
      },
      handlerTimeout: 8_000,
      schema: {
        querystring: noQuery,
        body: phoneSetupRequestSchema,
        response: { 200: setupResponseSchema, default: problemSchema },
      },
    },
    (request) => {
      const credential = readPhoneCredential(request.headers);
      if (credential === undefined) {
        throw new ApiProblem(401, 'deviceLoginInvalid', 'This phone has no login yet. Allow cookies and try again');
      }
      const credentialHash = createHash('sha256').update(credential).digest('hex');
      return setUpDevice(pool, 'phone', { code: request.body.code, credentialHash }, new Date());
    },
  );
}
