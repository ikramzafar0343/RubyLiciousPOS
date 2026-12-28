import { randomBytes } from 'node:crypto';
import type { IncomingHttpHeaders } from 'node:http';
import { ApiProblem } from '../../platform/problem.ts';

/** `__Host-` makes the browser refuse this cookie unless it is Secure and belongs to exactly this site. */
const name = '__Host-ruby-device';
/** Browsers keep a cookie for 400 days at most. The app renews it at every start. */
const maximumAgeSeconds = 400 * 24 * 60 * 60;

/**
 * The login of a phone, or undefined. The page cannot read the cookie, so a script cannot steal it. The
 * browser adds it by itself, so a request that another website started is refused.
 */
export function readPhoneCredential(headers: IncomingHttpHeaders): string | undefined {
  const credential = new RegExp(`(?:^|; )${name}=([A-Za-z0-9_-]{43})(?:;|$)`).exec(headers.cookie ?? '')?.[1];
  if (credential !== undefined) requireOwnPage(headers);
  return credential;
}

/** Every browser that can run the phone app sends this header, and a page cannot change it. */
export function requireOwnPage(headers: IncomingHttpHeaders): void {
  if (headers['sec-fetch-site'] !== 'same-origin') {
    throw new ApiProblem(403, 'wrongSite', 'Open the phone app itself to do this');
  }
}

export const newCredential = (): string => randomBytes(32).toString('base64url');

export const phoneCookie = (credential: string): string =>
  `${name}=${credential}; Path=/; Max-Age=${maximumAgeSeconds}; Secure; HttpOnly; SameSite=Strict`;
