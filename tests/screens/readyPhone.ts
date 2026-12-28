import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { readPhoneApp } from '@ruby/cloud-backend';
import { cashier, manager } from '@ruby/mobile-backend/test-support';
import { addPhoneStaff } from '../support/phone.ts';
import { makeSetupCode } from '../support/phoneRequests.ts';
import { roomyLimits, Shop } from '../support/shop.ts';
import type { PhoneWindow } from './phoneWindow.ts';

export const builtPhoneApp = join(import.meta.dirname, '../../mobile-app/frontend/out');

/** A shop whose server also gives out the built phone app, with a cashier and a manager who have PINs for phones. */
export async function openPhoneShop(): Promise<Shop> {
  if (!existsSync(join(builtPhoneApp, 'service-worker.js'))) throw new Error('Run "pnpm build:phone" first');
  const shop = await Shop.open(roomyLimits, await readPhoneApp(builtPhoneApp));
  await addPhoneStaff(shop);
  return shop;
}

export async function setUpPhone(phone: PhoneWindow, shop: Shop): Promise<void> {
  await phone.page.getByLabel('Setup code').fill(await makeSetupCode(shop, 'phone'));
  await phone.button('Connect this phone').tap();
  await phone.page.getByText('Who is selling?').waitFor();
}

export async function signIn(phone: PhoneWindow, person: 'cashier' | 'manager'): Promise<void> {
  await phone.button(`Test ${person}`).tap();
  await phone.typePin((person === 'manager' ? manager : cashier).pin);
}

/** Sets the phone up, signs the cashier in and starts a shift with Rs 5,000. */
export async function startPhone(phone: PhoneWindow, shop: Shop): Promise<void> {
  await phone.open(shop.address);
  await setUpPhone(phone, shop);
  await signIn(phone, 'cashier');
  await phone.page.getByLabel('Cash in the drawer, Rs').fill('5000');
  await phone.button('Start shift').tap();
  await phone.page.getByRole('heading', { level: 1, name: 'Full menu' }).waitFor();
}
