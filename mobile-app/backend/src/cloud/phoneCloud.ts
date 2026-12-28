import {
  changesResponseSchema,
  phoneLoginResponseSchema,
  phonePaths,
  phoneStaffListSchema,
  pictureResponseSchema,
  problemSchema,
  sendEntriesResponseSchema,
  setupResponseSchema,
  syncPaths,
  type ChangesResponse,
  type PhoneLoginResponse,
  type PhoneStaffList,
  type PictureResponse,
  type Problem,
  type SendEntriesResponse,
  type SetupResponse,
} from '@ruby/contracts';
import { askCloud, type CloudAnswer, type SyncCloud } from '@ruby/sync';
import type { TSchema } from 'typebox';
import { Check } from 'typebox/value';

/** The browser's own `fetch`. Tests give another one. */
export type Fetch = (path: string, init: RequestInit) => Promise<Response>;

export interface PhoneCloud extends SyncCloud<PhoneStaffList> {
  /** Gives this browser its login cookie, or renews it. With `isNew` the old one is replaced. */
  logIn(isNew: boolean, signal: AbortSignal): Promise<CloudAnswer<PhoneLoginResponse>>;
  setUp(code: string, signal: AbortSignal): Promise<CloudAnswer<SetupResponse>>;
}

const sendLimitMs = 10_000;
const readLimitMs = 5_000;

/** Checks answers without making code at run time, which the page's safety rules forbid (PWA-27). */
const isProblem = (body: unknown): body is Problem => Check(problemSchema, body);

/** The API has the same address as the app, and the browser adds the login cookie by itself (PWA-26). */
export function createPhoneCloud(send: Fetch): PhoneCloud {
  const ask = <Body>(path: string, schema: TSchema, limitMs: number, init: RequestInit, signal: AbortSignal) =>
    askCloud<Body>(
      () =>
        send(path, {
          ...init,
          cache: 'no-store',
          credentials: 'same-origin',
          redirect: 'error',
          signal: AbortSignal.any([signal, AbortSignal.timeout(limitMs)]),
        }),
      (body): body is Body => Check(schema, body),
      isProblem,
    );
  const post = <Body>(path: string, schema: TSchema, body: unknown, signal: AbortSignal) => {
    const headers = { 'content-type': 'application/json' };
    return ask<Body>(path, schema, sendLimitMs, { method: 'POST', headers, body: JSON.stringify(body) }, signal);
  };
  const get = <Body>(path: string, schema: TSchema, signal: AbortSignal) =>
    ask<Body>(path, schema, readLimitMs, {}, signal);
  return {
    logIn: (isNew, signal) => post<PhoneLoginResponse>(phonePaths.login, phoneLoginResponseSchema, { isNew }, signal),
    setUp: (code, signal) => post<SetupResponse>(phonePaths.setup, setupResponseSchema, { code }, signal),
    sendEntries: (request, signal) =>
      post<SendEntriesResponse>(syncPaths.entries, sendEntriesResponseSchema, request, signal),
    readChanges: ({ position, mark }, limit, signal) =>
      get<ChangesResponse>(
        `${syncPaths.changes}?after=${position}&mark=${mark}&limit=${limit}`,
        changesResponseSchema,
        signal,
      ),
    readPicture: (pictureId, signal) =>
      get<PictureResponse>(`${syncPaths.pictures}/${pictureId}`, pictureResponseSchema, signal),
    readStaff: (signal) => get<PhoneStaffList>(phonePaths.staff, phoneStaffListSchema, signal),
  };
}
