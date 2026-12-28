import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import { chromium, type Browser } from 'playwright-core';
import { CounterWindow } from '../screens/counterWindow.ts';

const program = fileURLToPath(
  new URL('../../desktop-app/backend/release/linux/linux-unpacked/ruby-licious-pos', import.meta.url),
);

/**
 * The finished, packed app with all its safety switches. Test tools cannot reach inside it, so the tests only use
 * its screen, as a person does.
 */
export class PackedCounter extends CounterWindow {
  private running: ChildProcess | null = null;
  private browser: Browser | null = null;

  get processId(): number {
    if (this.running?.pid === undefined) throw new Error('The app is not open');
    return this.running.pid;
  }

  /** Starts the app the way a shop does, without any way in for a test. */
  start(...extra: string[]): void {
    if (!existsSync(program)) throw new Error('Run "pnpm build:packed" first');
    this.running = spawn(
      program,
      ['--no-sandbox', '--password-store=gnome-libsecret', `--user-data-dir=${this.dataFolder}`, ...extra],
      { stdio: 'ignore' },
    );
  }

  override async open(): Promise<void> {
    const port = await freePort();
    this.start(`--remote-debugging-port=${port}`);
    this.browser = await connect(port);
    const page = await waitFor('the window', () => this.browser?.contexts()[0]?.pages()[0]);
    this.watch(page);
  }

  /** Closes the window, as a person does, and waits until the app has saved everything and ended. */
  override async close(): Promise<void> {
    const { running } = this;
    if (!running) return;
    this.running = null;
    if (running.exitCode !== null || running.signalCode !== null) return;
    const ended = new Promise((resolve) => running.once('exit', resolve));
    if (this.browser) await this.page.close();
    else running.kill('SIGKILL');
    await ended;
    this.browser = null;
  }
}

export async function waitFor<T>(what: string, look: () => T | undefined | false): Promise<T> {
  for (let tries = 0; tries < 100; tries += 1) {
    const found = look();
    if (found !== undefined && found !== false) return found;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Waited too long for ${what}`);
}

async function connect(port: number): Promise<Browser> {
  for (let tries = 0; ; tries += 1) {
    try {
      return await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
    } catch (error) {
      if (tries === 50) throw error;
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
  }
}

async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  await new Promise((resolve) => server.close(resolve));
  if (address === null || typeof address === 'string') throw new Error('No free port');
  return address.port;
}
