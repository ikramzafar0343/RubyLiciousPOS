import {
  blockResponseSchema,
  changesResponseSchema,
  deviceListSchema,
  devicePaths,
  pictureResponseSchema,
  problemSchema,
  sendEntriesResponseSchema,
  setupCodeResponseSchema,
  setupResponseSchema,
  staffChangeResponseSchema,
  staffListSchema,
  staffPaths,
  syncPaths,
  type BlockRequest,
  type BlockResponse,
  type ChangesResponse,
  type DeviceList,
  type PictureResponse,
  type Problem,
  type RestoredDevice,
  type SendEntriesRequest,
  type SendEntriesResponse,
  type SetupCodeRequest,
  type SetupCodeResponse,
  type SetupRequest,
  type SetupResponse,
  type StaffChangeRequest,
  type StaffChangeResponse,
  type StaffList,
} from '@ruby/contracts';
import type { FeedPlace } from '@ruby/desktop-database';
import { Ajv, type ValidateFunction } from 'ajv';

/**
 * `refused` is a clear no from the cloud. `unknown` means no trustworthy answer arrived, so the work may or
 * may not have been saved. The only safe reaction is to send the same thing again.
 */
export type CloudAnswer<Body> =
  | { readonly kind: 'ok'; readonly body: Body }
  | {
      readonly kind: 'refused';
      readonly code: string;
      readonly expectedSequence: number | null;
      readonly retryAfterSeconds: number;
    }
  | { readonly kind: 'unknown'; readonly reason: string; readonly retryAfterSeconds: number };

export interface CloudClient {
  sendEntries(request: SendEntriesRequest, signal: AbortSignal): Promise<CloudAnswer<SendEntriesResponse>>;
  readChanges(after: FeedPlace, limit: number, signal: AbortSignal): Promise<CloudAnswer<ChangesResponse>>;
  readPicture(pictureId: string, signal: AbortSignal): Promise<CloudAnswer<PictureResponse>>;
  readStaff(signal: AbortSignal): Promise<CloudAnswer<StaffList>>;
  changeStaff(request: StaffChangeRequest, signal: AbortSignal): Promise<CloudAnswer<StaffChangeResponse>>;
  makeSetupCode(request: SetupCodeRequest, signal: AbortSignal): Promise<CloudAnswer<SetupCodeResponse>>;
  listDevices(signal: AbortSignal): Promise<CloudAnswer<DeviceList>>;
  blockDevice(request: BlockRequest, signal: AbortSignal): Promise<CloudAnswer<BlockResponse>>;
}

const sendLimitMs = 10_000;
const readLimitMs = 5_000;
/** Refusals that pass by themselves, so they are treated like a lost answer. */
const temporaryStatuses = new Set([408, 425, 429]);

const ajv = new Ajv({ allowUnionTypes: true });
const isSendResponse = ajv.compile<SendEntriesResponse>(sendEntriesResponseSchema);
const isChangesResponse = ajv.compile<ChangesResponse>(changesResponseSchema);
const isPictureResponse = ajv.compile<PictureResponse>(pictureResponseSchema);
const isStaffList = ajv.compile<StaffList>(staffListSchema);
const isStaffChangeResponse = ajv.compile<StaffChangeResponse>(staffChangeResponseSchema);
const isSetupResponse = ajv.compile<SetupResponse>(setupResponseSchema);
const isSetupCodeResponse = ajv.compile<SetupCodeResponse>(setupCodeResponseSchema);
const isDeviceList = ajv.compile<DeviceList>(deviceListSchema);
const isBlockResponse = ajv.compile<BlockResponse>(blockResponseSchema);
const isProblem = ajv.compile<Problem>(problemSchema);

export function createCloudClient(address: string, credential: string): CloudClient {
  const base = readAddress(address);
  const headers = { authorization: `Bearer ${credential}` };
  const send = <Body>(path: string, isBody: ValidateFunction<Body>, request: unknown, signal: AbortSignal) =>
    post(new URL(path, base), isBody, request, headers, signal);
  const read = <Body>(path: string, isBody: ValidateFunction<Body>, signal: AbortSignal) =>
    ask(new URL(path, base), isBody, {
      headers,
      signal: AbortSignal.any([signal, AbortSignal.timeout(readLimitMs)]),
    });
  return {
    sendEntries: (request, signal) => send(syncPaths.entries, isSendResponse, request, signal),
    readChanges: ({ position, mark }, limit, signal) =>
      read(`${syncPaths.changes}?after=${position}&mark=${mark}&limit=${limit}`, isChangesResponse, signal),
    readPicture: (pictureId, signal) => read(`${syncPaths.pictures}/${pictureId}`, isPictureResponse, signal),
    readStaff: (signal) => read(staffPaths.staff, isStaffList, signal),
    changeStaff: (request, signal) => send(staffPaths.changes, isStaffChangeResponse, request, signal),
    makeSetupCode: (request, signal) => send(devicePaths.setupCodes, isSetupCodeResponse, request, signal),
    listDevices: (signal) => read(devicePaths.devices, isDeviceList, signal),
    blockDevice: (request, signal) => send(devicePaths.block, isBlockResponse, request, signal),
  };
}

/** Sent with the login that this PC had before a backup was put back. */
export function sendReplacement(
  address: string,
  oldLogin: string,
  request: RestoredDevice,
  signal: AbortSignal,
): Promise<CloudAnswer<SetupResponse>> {
  const url = new URL(devicePaths.replace, readAddress(address));
  return post(url, isSetupResponse, request, { authorization: `Bearer ${oldLogin}` }, signal);
}

/** The only request without a device login, because it creates one. */
export function sendSetup(
  address: string,
  request: SetupRequest,
  signal: AbortSignal,
): Promise<CloudAnswer<SetupResponse>> {
  return post(new URL(devicePaths.setup, readAddress(address)), isSetupResponse, request, {}, signal);
}

function readAddress(address: string): URL {
  const base = new URL(address);
  if (base.protocol !== 'https:' && base.hostname !== '127.0.0.1') {
    throw new Error('The cloud address must start with https://');
  }
  return base;
}

function post<Body>(
  url: URL,
  isBody: ValidateFunction<Body>,
  request: unknown,
  headers: Record<string, string>,
  signal: AbortSignal,
): Promise<CloudAnswer<Body>> {
  return ask(url, isBody, {
    method: 'POST',
    headers: { ...headers, 'content-type': 'application/json' },
    body: JSON.stringify(request),
    signal: AbortSignal.any([signal, AbortSignal.timeout(sendLimitMs)]),
  });
}

async function ask<Body>(url: URL, isBody: ValidateFunction<Body>, init: RequestInit): Promise<CloudAnswer<Body>> {
  let response: Response;
  let body: unknown;
  try {
    response = await fetch(url, { ...init, redirect: 'error' });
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
