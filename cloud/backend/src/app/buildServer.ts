import { randomUUID } from 'node:crypto';
import { maximumRequestBytes, problemSchema } from '@ruby/contracts';
import fastify, { type FastifyInstance, type FastifyServerOptions } from 'fastify';
import { DatabaseError, type ClientConfig } from 'pg';
import { closeConnectionsOnShutdown } from './closeConnections.ts';
import { servePhoneApp, type PhoneAppFiles } from './phoneApp.ts';
import { createAdmission, type RequestLimits } from '../features/devices/admitDevice.ts';
import { registerPhoneRoutes } from '../features/devices/http/phoneRoutes.ts';
import { registerDeviceRoutes } from '../features/devices/http/deviceRoutes.ts';
import { registerStaffRoutes } from '../features/staff/http/staffRoutes.ts';
import { registerSyncRoutes } from '../features/sync/http/syncRoutes.ts';
import { createPool } from '../platform/database.ts';
import { ApiProblem, classifyError, toProblemBody } from '../platform/problem.ts';

export interface ServerSettings {
  readonly database: ClientConfig;
  readonly poolSize: number;
  /** Addresses of the proxies in front of the API, or false when there is none. */
  readonly trustedProxies: string[] | false;
  readonly limits: RequestLimits;
  /** The files of the phone app, or null when this server does not give it out. */
  readonly phoneApp: PhoneAppFiles | null;
  readonly logger: NonNullable<FastifyServerOptions['logger']>;
}

export const defaultLimits: RequestLimits = {
  perAddress: 300,
  sendsPerDevice: 120,
  readsPerDevice: 120,
  managerActionsPerDevice: 10,
  setupsPerAddress: 10,
};

/** Puts the API together. Closing the server finishes current requests and then closes the database. */
export function buildServer(settings: ServerSettings): FastifyInstance {
  const app = fastify({
    logger: settings.logger,
    trustProxy: settings.trustedProxies,
    bodyLimit: maximumRequestBytes,
    requestTimeout: 10_000,
    handlerTimeout: 3_000,
    genReqId: () => randomUUID(),
    ajv: {
      customOptions: { removeAdditional: false, coerceTypes: false, useDefaults: false, allowUnionTypes: true },
    },
  });
  const pool = createPool(settings.database, settings.poolSize, (error) =>
    app.log.warn(safeErrorDetails(error), 'an idle database connection was lost'),
  );
  app.addHook('onClose', () => pool.end());
  closeConnectionsOnShutdown(app);

  app.setErrorHandler(async (error, request, reply) => {
    const problem = classifyError(error);
    if (problem.status >= 500) request.log.error(safeErrorDetails(error), problem.code);
    if (problem.retryAfterSeconds !== undefined) reply.header('retry-after', problem.retryAfterSeconds);
    return reply.code(problem.status).type('application/problem+json').send(toProblemBody(problem, request.id));
  });
  app.setNotFoundHandler(async (request, reply) => {
    const problem = new ApiProblem(404, 'notFound', 'There is nothing at this address');
    return reply.code(404).type('application/problem+json').send(toProblemBody(problem, request.id));
  });

  // Answers hold customers and logins, so nothing between the server and the device may keep them.
  app.addHook('onSend', async (request, reply) => {
    if (request.url.startsWith('/api/')) reply.header('cache-control', 'no-store');
  });

  registerHealthRoutes(app, async () => {
    await pool.query('SELECT number FROM schema_migrations LIMIT 1');
  });
  const admission = createAdmission(pool, settings.limits);
  registerSyncRoutes(app, pool, admission, settings.limits);
  registerDeviceRoutes(app, pool, admission, settings.limits);
  registerStaffRoutes(app, pool, admission, settings.limits);
  registerPhoneRoutes(app, pool, settings.limits);
  if (settings.phoneApp !== null) servePhoneApp(app, settings.phoneApp);
  return app;
}

function registerHealthRoutes(app: FastifyInstance, checkDatabase: () => Promise<void>): void {
  const schema = {
    response: {
      200: {
        type: 'object',
        additionalProperties: false,
        required: ['status'],
        properties: { status: { type: 'string' } },
      },
      default: problemSchema,
    },
  };
  app.get('/api/v1/health/alive', { schema }, () => ({ status: 'alive' }));
  app.get('/api/v1/health/ready', { schema }, async () => {
    await checkDatabase();
    return { status: 'ready' };
  });
}

/** Database errors can quote a customer's details, so only their codes and names are logged. */
function safeErrorDetails(error: unknown): Record<string, unknown> {
  if (error instanceof DatabaseError) {
    return { databaseCode: error.code, table: error.table, constraint: error.constraint, routine: error.routine };
  }
  if (error instanceof ApiProblem && error.cause !== undefined) return safeErrorDetails(error.cause);
  return { err: error };
}
