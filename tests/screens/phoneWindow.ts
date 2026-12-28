import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type BrowserContext, type Page } from 'playwright-core';

const pictureFolder = process.env['SCREEN_PICTURES'];
/** 2 makes sharp pictures to show to people. */
const pictureScale = Number(process.env['SCREEN_SCALE'] ?? '1');

/** The real, built phone app in Chrome, in the size of a phone, with its own empty profile. */
export class PhoneWindow {
  private readonly profile = mkdtempSync(join(tmpdir(), 'ruby-pos-phone-'));
  /** Everything the screen wrote as an error. A good run leaves this empty. */
  readonly errors: string[] = [];
  /** Runs in every page before the app, to stand in for a part that this computer does not have. */
  beforeOpen: (() => void) | null = null;
  private context: BrowserContext | null = null;
  private window: Page | null = null;

  get page(): Page {
    if (!this.window) throw new Error('The app is not open');
    return this.window;
  }
  get browser(): BrowserContext {
    if (!this.context) throw new Error('The browser is not open');
    return this.context;
  }

  async open(address: string, size = { width: 390, height: 844 }): Promise<void> {
    this.context = await chromium.launchPersistentContext(this.profile, {
      executablePath: process.env['CHROME_PATH'] ?? '/opt/pw-browsers/chromium',
      viewport: size,
      deviceScaleFactor: pictureScale,
      hasTouch: true,
      isMobile: true,
      locale: 'en-GB',
    });
    if (this.beforeOpen) await this.context.addInitScript(this.beforeOpen);
    const page = this.context.pages()[0] ?? (await this.context.newPage());
    this.window = page;
    page.setDefaultTimeout(8_000);
    page.on('pageerror', (error) => this.errors.push(error.message));
    page.on('console', (message) => {
      // Chrome itself writes this line when a phone has no internet. The app shows it as "Offline".
      const isNoInternet = message.text().includes('net::ERR_');
      if (message.type() === 'error' && !isNoInternet) this.errors.push(message.text());
    });
    await page.goto(address);
  }

  async close(): Promise<void> {
    await this.context?.close();
    this.context = null;
  }

  async dispose(): Promise<void> {
    await this.close();
    rmSync(this.profile, { recursive: true, force: true });
  }

  button = (name: string | RegExp) => this.page.getByRole('button', { name, exact: typeof name === 'string' });

  async typePin(pin: string): Promise<void> {
    for (const digit of pin) await this.button(digit).tap();
  }

  async addDish(name: string, size?: string): Promise<void> {
    await this.button(new RegExp(`^Add ${name},`)).tap();
    if (size === undefined) return;
    const sizes = this.page.getByRole('group', { name: `Size of ${name}` });
    await sizes.getByRole('button', { name: new RegExp(`^${size}`) }).tap();
  }

  /** Opens one part of the app from the side menu. */
  async openPart(name: string): Promise<void> {
    await this.button('Open menu').tap();
    await this.page
      .getByRole('navigation', { name: 'All parts' })
      .getByRole('button', { name: new RegExp(`^${name}`) })
      .tap();
    await this.page.getByRole('heading', { level: 1, name: name === 'Sale' ? 'Full menu' : name }).waitFor();
  }

  /** Checks the present screen in the usual and in the narrowest size, and takes its picture. */
  async check(name: string): Promise<void> {
    await this.picture(name);
    assert.deepEqual(await this.layoutFaults(), [], name);
    await this.page.setViewportSize({ width: 360, height: 640 });
    assert.deepEqual(await this.layoutFaults(), [], `${name}, narrow`);
    await this.picture(`narrow/${name}`);
    await this.page.setViewportSize({ width: 390, height: 844 });
  }

  ticket = (orderNumber: string) => this.page.getByRole('article').filter({ hasText: orderNumber });

  /** Waits for the short message at the bottom of the screen. */
  async said(text: string | RegExp): Promise<void> {
    await this.page.getByRole('status').filter({ hasText: text }).first().waitFor();
  }

  /** Nothing may scroll sideways, and everything to tap is at least 44 px high (UI-20). */
  async layoutFaults(): Promise<string[]> {
    return this.page.evaluate(() => {
      const faults: string[] = [];
      const wide = document.documentElement.scrollWidth - window.innerWidth;
      if (wide > 0) faults.push(`The page is ${wide} px too wide`);
      for (const one of document.querySelectorAll<HTMLElement>('button, input, a')) {
        const { width, height, right } = one.getBoundingClientRect();
        if (width === 0) continue;
        const name = one.getAttribute('aria-label') ?? one.textContent;
        // Categories and stages are rows that scroll sideways. Nothing else may be cut off.
        const edge = one.closest('dialog[open] > *')?.getBoundingClientRect().right ?? window.innerWidth;
        if (right > edge && !one.closest('[role=group]')) faults.push(`${name} is cut off`);
        if (one.tagName === 'BUTTON' && name.trim() === '') faults.push('A button without a name');
        if (height < 43.5 || width < 39.5) faults.push(`${name}: ${Math.round(width)} × ${Math.round(height)}`);
      }
      return faults;
    });
  }

  /** Saves a picture of the screen when a folder for them is given. */
  async picture(name: string): Promise<void> {
    if (pictureFolder === undefined) return;
    mkdirSync(pictureFolder, { recursive: true });
    await this.page.waitForTimeout(350);
    await this.page.screenshot({ scale: 'device', path: join(pictureFolder, `${name}.png`) });
  }
}
