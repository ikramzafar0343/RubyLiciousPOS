import { addSetupCode } from '@ruby/cloud-database';
import type { DeviceKind } from '@ruby/contracts';
import type { Shop } from './shop.ts';

/** Asks the API as the page of the phone app does. A cookie is sent only when one is given. */
export function askAsPhone(
  shop: Shop,
  path: string,
  { body, cookie, site = 'same-origin' }: { body?: unknown; cookie?: string; site?: string | null } = {},
): Promise<Response> {
  return fetch(shop.address + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...(cookie === undefined ? {} : { cookie }),
      ...(site === null ? {} : { 'sec-fetch-site': site }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

export const cookieOf = (response: Response): string => response.headers.get('set-cookie')?.split(';')[0] ?? '';

export async function makeSetupCode(shop: Shop, kind: DeviceKind, name = 'Test device'): Promise<string> {
  const client = await shop.cloud.owner.connect();
  try {
    return await addSetupCode(client, shop.restaurantId, kind, name);
  } finally {
    client.release();
  }
}
