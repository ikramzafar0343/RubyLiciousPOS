import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import type { TestDatabase } from '@ruby/cloud-database/test-support';

const starter = fileURLToPath(new URL('../../cloud/backend/src/app/startServer.ts', import.meta.url));

/** The real API as its own process, started the way a host starts it, so it can really be killed. */
export class ApiProcess {
  readonly port: number;
  private readonly environment: NodeJS.ProcessEnv;
  private child: ChildProcess | null = null;
  output = '';

  constructor(cloud: TestDatabase, port: number, environment: NodeJS.ProcessEnv = {}) {
    const { user, password, port: databasePort, database } = cloud.apiConnection();
    this.port = port;
    const url = new URL(`postgres://127.0.0.1:${String(databasePort)}/${String(database)}`);
    url.username = String(user);
    url.password = String(password);
    this.environment = {
      ...process.env,
      DATABASE_URL: url.href,
      DATABASE_TLS: 'off',
      DATABASE_POOL_SIZE: '10',
      HOST: '127.0.0.1',
      PORT: String(port),
      TRUSTED_PROXIES: 'none',
      ...environment,
    };
  }

  async start(): Promise<void> {
    const child = spawn(process.execPath, ['--no-warnings', starter], {
      env: this.environment,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    this.child = child;
    child.stdout.on('data', (chunk: Buffer) => (this.output += chunk.toString()));
    child.stderr.on('data', (chunk: Buffer) => (this.output += chunk.toString()));
    for (let attempt = 0; attempt < 200; attempt += 1) {
      if (child.exitCode !== null) throw new Error(`The API stopped: ${this.output}`);
      const ready = await fetch(`http://127.0.0.1:${this.port}/api/v1/health/ready`).then(
        (response) => response.ok,
        () => false,
      );
      if (ready) return;
      await wait(25);
    }
    throw new Error(`The API did not start: ${this.output}`);
  }

  /** `SIGKILL` stops it in the middle of anything. `SIGTERM` asks it to finish first. */
  async stop(signal: 'SIGKILL' | 'SIGTERM'): Promise<number | null> {
    const { child } = this;
    if (!child || child.exitCode !== null || child.signalCode !== null) return child?.exitCode ?? null;
    child.kill(signal);
    const [code] = (await once(child, 'exit')) as [number | null];
    return code;
  }
}
