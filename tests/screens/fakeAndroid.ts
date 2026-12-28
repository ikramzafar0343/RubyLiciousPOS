import type { PhoneWindow } from './phoneWindow.ts';

export interface FakeAndroid {
  readonly papers: number[];
  /** What the person does with the list of printers. */
  choice: 'done' | 'cancelled' | 'failed';
}
export type AndroidWindow = Window & {
  fakeAndroid: FakeAndroid;
  rubyAndroidAnswer: (callId: number, outcome: string) => void;
};

/** Stands in for the Android app around the page. The emulator and a real phone prove the rest. */
export function addFakeAndroid(): void {
  const android: FakeAndroid = { papers: [], choice: 'cancelled' };
  let isChosen = false;
  const answer = (callId: number, outcome: string): void =>
    void setTimeout(() => (window as unknown as AndroidWindow).rubyAndroidAnswer(callId, outcome), 5);
  Object.assign(window, {
    fakeAndroid: android,
    rubyAndroid: {
      hasPrinter: () => isChosen,
      ask: (callId: number, step: string, base64: string) => {
        if (step === 'choose') {
          isChosen = android.choice === 'done';
          answer(callId, android.choice);
          return;
        }
        if (step === 'open') android.papers.push(0);
        const at = android.papers.length - 1;
        if (step === 'write') android.papers[at] = (android.papers[at] ?? 0) + atob(base64).length;
        answer(callId, 'done');
      },
    },
  });
}

/** The first start of the installed app: its first manager, who then starts a shift with Rs 5,000. */
export async function startAlone(phone: PhoneWindow, address: string, pin: string): Promise<void> {
  phone.beforeOpen = addFakeAndroid;
  await phone.open(address);
  const { page } = phone;
  await phone.button('Start on this phone').tap();
  await page.getByLabel('Name').fill('Test owner');
  await page.getByLabel('New PIN, 6 numbers').fill(pin);
  await page.getByLabel('The same PIN again').fill(pin);
  await phone.button('Save manager').tap();
  await page.getByText('Who is selling?').waitFor();
  await phone.typePin(pin);
  await page.getByLabel('Cash in the drawer, Rs').fill('5000');
  await phone.button('Start shift').tap();
  await page.getByRole('heading', { level: 1, name: 'Full menu' }).waitFor();
}
