import type { Problem } from '@ruby/contracts';
import { DatabaseError } from 'pg';

/** An expected refusal with a stable code. Its title is safe to show. */
export class ApiProblem extends Error {
  readonly status: number;
  readonly code: string;
  readonly retryAfterSeconds: number | undefined;
  readonly expectedSequence: number | undefined;

  constructor(
    status: number,
    code: string,
    title: string,
    extra: { retryAfterSeconds?: number; expectedSequence?: number; cause?: unknown } = {},
  ) {
    super(title, { cause: extra.cause });
    this.name = 'ApiProblem';
    this.status = status;
    this.code = code;
    this.retryAfterSeconds = extra.retryAfterSeconds;
    this.expectedSequence = extra.expectedSequence;
  }
}

export function toProblemBody(problem: ApiProblem, requestId: string): Problem {
  return {
    type: 'about:blank',
    title: problem.message,
    status: problem.status,
    code: problem.code,
    requestId,
    ...(problem.expectedSequence === undefined ? {} : { expectedSequence: problem.expectedSequence }),
  };
}

export const unavailable = (cause: unknown): ApiProblem =>
  new ApiProblem(503, 'temporarilyUnavailable', 'The service is busy. Send the same request again', {
    retryAfterSeconds: 1,
    cause,
  });

/** Turns any error into an honest answer. Internal details stay in the log. */
export function classifyError(error: unknown): ApiProblem {
  if (error instanceof ApiProblem) return error;
  if (isTemporary(error)) return unavailable(error);

  const { statusCode, code } = readFastifyError(error);
  if (code === 'FST_ERR_VALIDATION') return new ApiProblem(400, 'requestInvalid', 'The request is not valid');
  if (statusCode === 413) return new ApiProblem(413, 'requestTooLarge', 'The request is too large');
  if (statusCode === 415) return new ApiProblem(415, 'contentTypeInvalid', 'The request must be JSON');
  if (statusCode === 503) return unavailable(error);
  if (statusCode !== undefined && statusCode >= 400 && statusCode < 500) {
    return new ApiProblem(statusCode, 'requestInvalid', 'The request is not valid');
  }
  return new ApiProblem(500, 'internalError', 'Something went wrong in the cloud');
}

/** Lost connections, time limits, lock waits, shutdowns and a full or overloaded database server. */
function isTemporary(error: unknown): boolean {
  if (error instanceof DatabaseError) {
    return /^(08|53|57|58)|^(40001|40P01|55P03|25P02|25P03|25P04)$/.test(error.code ?? '');
  }
  if (!(error instanceof Error)) return false;
  const { code } = error as NodeJS.ErrnoException;
  return (
    ['ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'EPIPE', 'ENOTFOUND', 'EAI_AGAIN'].includes(code ?? '') ||
    /^(timeout exceeded when trying to connect|Query read timeout|Connection terminated|Client has encountered a connection error)/.test(
      error.message,
    )
  );
}

function readFastifyError(error: unknown): { statusCode: number | undefined; code: string | undefined } {
  const { statusCode, code } = (error ?? {}) as { statusCode?: unknown; code?: unknown };
  return {
    statusCode: typeof statusCode === 'number' ? statusCode : undefined,
    code: typeof code === 'string' ? code : undefined,
  };
}
