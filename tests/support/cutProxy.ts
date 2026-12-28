import { connect, createServer, type AddressInfo, type Socket } from 'node:net';

/** Where one request breaks. Bytes are counted from the start of that request or of its answer. */
export type Cut =
  | { readonly at: 'connect' }
  | { readonly at: 'request' | 'answer'; readonly afterBytes: number }
  /** The cloud gets everything and works on it, but not one byte of its answer comes back. */
  | { readonly at: 'answerLost' };

export interface CutProxy {
  readonly address: string;
  /** Cuts made so far. */
  readonly cuts: () => number;
  close(): Promise<void>;
}

/** Real TCP connections between the counter and the cloud, which break where the test says. */
export async function startCutProxy(cloudPort: number, nextCut: () => Cut | null): Promise<CutProxy> {
  const sockets = new Set<Socket>();
  let cutsMade = 0;
  const server = createServer((device) => {
    const cloud = connect(cloudPort, '127.0.0.1');
    for (const socket of [device, cloud]) {
      sockets.add(socket);
      socket.on('error', () => socket.destroy());
      socket.on('close', () => sockets.delete(socket));
    }
    device.on('close', () => cloud.destroy());
    cloud.on('close', () => device.destroy());
    const breakNow = (): void => {
      cutsMade += 1;
      device.resetAndDestroy();
      cloud.destroy();
    };

    // One connection carries many requests, so a new cut is chosen when each request begins.
    let cut: Cut | null = null;
    let direction: 'request' | 'answer' = 'answer';
    let passed = 0;
    const forward = (part: 'request' | 'answer', to: Socket, chunk: Buffer): void => {
      if (device.destroyed || cloud.destroyed) return;
      if (direction !== part) {
        direction = part;
        passed = 0;
        if (part === 'request') cut = nextCut();
      }
      const stopAfter = cut?.at === part ? cut.afterBytes : Number.POSITIVE_INFINITY;
      if (cut?.at === 'connect' || (part === 'answer' && cut?.at === 'answerLost')) breakNow();
      else if (passed + chunk.length <= stopAfter) to.write(chunk);
      else if (stopAfter === passed) breakNow();
      else to.write(chunk.subarray(0, stopAfter - passed), breakNow);
      passed += chunk.length;
    };
    device.on('data', (chunk: Buffer) => forward('request', cloud, chunk));
    cloud.on('data', (chunk: Buffer) => forward('answer', device, chunk));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    address: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    cuts: () => cutsMade,
    close: async () => {
      for (const socket of sockets) socket.destroy();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}
