import type { Problem } from '@ruby/contracts';

export interface Refusal {
  readonly kind: 'refused';
  readonly code: string;
  readonly expectedSequence: number | null;
  readonly retryAfterSeconds: number;
}

/**
 * `refused` is a clear no from the cloud. `unknown` means no trustworthy answer arrived, so the work may or
 * may not have been saved. The only safe reaction is to send the same thing again.
 */
export type CloudAnswer<Body> =
  | { readonly kind: 'ok'; readonly body: Body }
  | Refusal
  | { readonly kind: 'unknown'; readonly reason: string; readonly retryAfterSeconds: number };

/** Refusals that pass by themselves, so they are treated like a lost answer. */
const temporaryStatuses = new Set([408, 425, 429]);

/** Sends one request and sorts whatever comes back into the three kinds of answer. It never throws. */
export async function askCloud<Body>(
  send: () => Promise<Response>,
  isBody: (body: unknown) => body is Body,
  isProblem: (body: unknown) => body is Problem,
): Promise<CloudAnswer<Body>> {
  let response: Response;
  let body: unknown;
  try {
    response = await send();
    body = await response.json();
  } catch (error) {
    return { kind: 'unknown', reason: describe(error), retryAfterSeconds: 0 };
  }

  const retryAfterSeconds = readRetryAfter(response.headers.get('retry-after'));
  if (response.status === 200) {
    return isBody(body) ? { kind: 'ok', body } : { kind: 'unknown', reason: 'answerNotUnderstood', retryAfterSeconds };
  }
  if (!isProblem(body)) return { kind: 'unknown', reason: `httpStatus${response.status}`, retryAfterSeconds };
  if (response.status >= 500 || temporaryStatuses.has(response.status)) {
    return { kind: 'unknown', reason: body.code, retryAfterSeconds };
  }
  return { kind: 'refused', code: body.code, expectedSequence: body.expectedSequence ?? null, retryAfterSeconds };
}

function readRetryAfter(value: string | null): number {
  const seconds = Number(value ?? 0);
  return Number.isInteger(seconds) && seconds >= 0 ? Math.min(seconds, 3_600) : 0;
}

/** A short code only. The full error could contain an address. */
function describe(error: unknown): string {
  if (!(error instanceof Error)) return 'connectionFailed';
  if (error.name === 'TimeoutError') return 'noAnswerInTime';
  if (error.name === 'AbortError') return 'stopped';
  return 'connectionFailed';
}
