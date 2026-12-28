import { addCounterSetupCode } from '@ruby/cloud-database';
import type { Shop } from '../support/shop.ts';
import type { CounterWindow } from './counterWindow.ts';

export const managerPin = '583021';

export async function setupCodeFor(shop: Shop): Promise<string> {
  const client = await shop.cloud.owner.connect();
  try {
    return await addCounterSetupCode(client, shop.restaurantId, 'Counter 1');
  } finally {
    client.release();
  }
}

/** Sets a new PC up, adds the manager "Test owner" and starts a shift with Rs 5,000. */
export async function startCounter(counter: CounterWindow, shop: Shop): Promise<void> {
  await shop.cloud.rows('DELETE FROM staff');
  await counter.open();
  const { page } = counter;
  await counter.button('I have a cloud address and a code').click();
  await page.getByLabel('Cloud address').fill(shop.address);
  await page.getByLabel('Setup code').fill(await setupCodeFor(shop));
  await counter.button('Connect this PC').click();
  await page.getByLabel('Name').fill('Test owner');
  await page.getByLabel('New PIN, 6 numbers').fill(managerPin);
  await page.getByLabel('The same PIN again').fill(managerPin);
  await counter.button('Save manager').click();
  await page.getByText('Who is at the counter?').waitFor();
  await page.keyboard.type(managerPin);
  await page.getByLabel('Cash in the drawer, Rs').fill('5000');
  await counter.button('Start shift').click();
  await page.getByRole('heading', { level: 1, name: 'Full menu' }).waitFor();
}
