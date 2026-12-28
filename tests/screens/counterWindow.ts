import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { _electron, type ElectronApplication, type Page } from 'playwright-core';
import { appFolder, findElectron } from './electronPath.ts';

const pictureFolder = process.env['SCREEN_PICTURES'];
/** 2 makes sharp pictures to show to people. */
const pictureScale = process.env['SCREEN_SCALE'] ?? '1';

/** The real, built counter app in its own window, with its own empty data folder. */
export class CounterWindow {
  readonly dataFolder = mkdtempSync(join(tmpdir(), 'ruby-pos-screens-'));
  /** Everything the screen wrote as an error. A good run leaves this empty. */
  readonly errors: string[] = [];
  private app: ElectronApplication | null = null;
  protected window: Page | null = null;

  get page(): Page {
    if (!this.window) throw new Error('The app is not open');
    return this.window;
  }

  async open(size = { width: 1440, height: 900 }): Promise<void> {
    const app = await _electron.launch({
      executablePath: findElectron(),
      // Only Windows can encrypt with the login of the user, so the test computer uses a plain store.
      args: [
        '--no-sandbox',
        '--password-store=basic',
        `--force-device-scale-factor=${pictureScale}`,
        `--user-data-dir=${this.dataFolder}`,
        appFolder,
      ],
    });
    this.app = app;
    await app.evaluate(({ safeStorage }) => safeStorage.setUsePlainTextEncryption(true));
    const page = await app.firstWindow();
    this.watch(page);
    await this.resize(size);
  }

  protected watch(page: Page): void {
    this.window = page;
    page.setDefaultTimeout(8_000);
    page.on('pageerror', (error) => this.errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') this.errors.push(message.text());
    });
  }

  async resize({ width, height }: { width: number; height: number }): Promise<void> {
    await this.app?.evaluate(
      ({ BrowserWindow }, [wide, high]) => {
        const [window] = BrowserWindow.getAllWindows();
        window?.unmaximize();
        window?.setContentSize(wide, high);
      },
      [width, height] as const,
    );
    await this.page.waitForFunction((wide) => window.innerWidth === wide, width);
  }

  async close(): Promise<void> {
    await this.app?.close();
    this.app = null;
  }

  async dispose(): Promise<void> {
    await this.close();
    rmSync(this.dataFolder, { recursive: true, force: true });
  }

  /** Answers the next Windows file or folder dialog, which a test cannot click. */
  async chooseNext(path: string): Promise<void> {
    await this.app?.evaluate(({ dialog }, chosen) => {
      dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [chosen] });
    }, path);
  }

  button = (name: string | RegExp) => this.page.getByRole('button', { name, exact: typeof name === 'string' });

  async goTo(module: string): Promise<void> {
    await this.page.getByRole('navigation').getByRole('link', { name: module }).click();
    await this.page.getByRole('heading', { level: 1, name: module }).waitFor();
  }

  async signIn(name: string, pin: string): Promise<void> {
    await this.page.getByRole('button', { name: new RegExp(name) }).click();
    await this.page.keyboard.type(pin);
  }

  /** Taps a dish on the Sale screen, and its size when it has more than one. */
  async addDish(name: string, size?: string): Promise<void> {
    await this.button(new RegExp(`^Add ${name},`)).click();
    if (size === undefined) return;
    const sizes = this.page.getByRole('group', { name: `Size of ${name}` });
    await sizes.getByRole('button', { name: new RegExp(`^${size}`) }).click();
  }

  /** Closes the app and opens it again with the same data, as a new day at the shop does. */
  async restart(): Promise<void> {
    await this.close();
    await this.open();
  }

  /** The column of one stage on the Orders screen. */
  column = (stage: string) => this.page.getByRole('region', { name: stage, exact: true });

  ticket = (orderNumber: string) => this.page.getByRole('article').filter({ hasText: orderNumber });

  /** Waits for the short message at the bottom of the screen. */
  async said(text: string | RegExp): Promise<void> {
    await this.page.getByRole('status').filter({ hasText: text }).first().waitFor();
  }

  /** Saves a picture of the window when a folder for them is given. */
  async picture(name: string): Promise<void> {
    if (pictureFolder === undefined) return;
    mkdirSync(pictureFolder, { recursive: true });
    await this.page.waitForTimeout(350);
    await this.page.screenshot({ scale: 'device', path: join(pictureFolder, `${name}.png`) });
  }
}
