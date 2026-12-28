import {
  changesResponseSchema,
  feedMarkPattern,
  pictureResponseSchema,
  problemSchema,
  sendEntriesRequestSchema,
  sendEntriesResponseSchema,
  syncPaths,
  uuid,
  type SendEntriesRequest,
} from '@ruby/contracts';
import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { noQuery } from '../../../platform/noQuery.ts';
import type { Admission, RequestLimits } from '../../devices/admitDevice.ts';
import { listChanges, readPicture } from '../application/listChanges.ts';
import { receiveEntries } from '../application/receiveEntries.ts';

const changesQuerySchema = {
  type: 'object',
  additionalProperties: false,
  required: ['after', 'mark', 'limit'],
  properties: {
    after: { type: 'string', pattern: '^(0|[1-9][0-9]{0,14})$' },
    mark: { type: 'string', pattern: feedMarkPattern },
    limit: { type: 'string', pattern: '^([1-9]|[1-4][0-9]|50)$' },
  },
} as const;

export function registerSyncRoutes(
  app: FastifyInstance,
  pool: Pool,
  { admit, deviceOf }: Admission,
  limits: RequestLimits,
): void {
  app.post<{ Body: SendEntriesRequest }>(
    syncPaths.entries,
    {
      onRequest: admit('send', limits.sendsPerDevice),
      handlerTimeout: 8_000,
      schema: {
        querystring: noQuery,
        body: sendEntriesRequestSchema,
        response: { 200: sendEntriesResponseSchema, default: problemSchema },
      },
    },
    (request) => receiveEntries(pool, deviceOf(request), request.body, new Date()),
  );

  app.get<{ Querystring: { after: string; mark: string; limit: string } }>(
    syncPaths.changes,
    {
      onRequest: admit('read', limits.readsPerDevice),
      handlerTimeout: 3_000,
      schema: { querystring: changesQuerySchema, response: { 200: changesResponseSchema, default: problemSchema } },
    },
    (request) => {
      const { after, mark, limit } = request.query;
      return listChanges(pool, deviceOf(request), { position: Number(after), mark }, Number(limit));
    },
  );

  app.get<{ Params: { pictureId: string } }>(
    `${syncPaths.pictures}/:pictureId`,
    {
      onRequest: admit('read', limits.readsPerDevice),
      handlerTimeout: 3_000,
      schema: {
        querystring: noQuery,
        params: { type: 'object', required: ['pictureId'], properties: { pictureId: uuid } },
        response: { 200: pictureResponseSchema, default: problemSchema },
      },
    },
    (request) => readPicture(pool, deviceOf(request), request.params.pictureId),
  );
}
