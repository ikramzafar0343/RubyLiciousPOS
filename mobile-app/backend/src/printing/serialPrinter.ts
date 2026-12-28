/** The parts of Web Serial that are used here. TypeScript does not know them yet. */
export interface SerialPort {
  open(options: { readonly baudRate: number; readonly bufferSize?: number }): Promise<void>;
  close(): Promise<void>;
  readonly writable: WritableStream<Uint8Array> | null;
  /** False after the printer was switched off or is too far away. */
  readonly connected?: boolean;
}

export interface Serial {
  requestPort(options: unknown): Promise<SerialPort>;
  getPorts(): Promise<SerialPort[]>;
}

/** The standard service of Bluetooth Classic printers (SPP). */
const serialService = '00001101-0000-1000-8000-00805f9b34fb';
const connectLimitMs = 5_000;
const sendLimitMs = 15_000;
/** Low-cost printers lose bytes when too many come at once. */
const bytesPerPiece = 512;

/** `failed`: nothing was printed. `unknown`: some of the paper may have come out (PRN-09). */
export class PrintFailed extends Error {
  readonly state: 'failed' | 'unknown';

  constructor(state: 'failed' | 'unknown', message: string) {
    super(message);
    this.state = state;
  }
}

/** The Bluetooth printer that a person chose. Chrome remembers the choice for this app (PWA-21). */
export class SerialPrinter {
  private readonly serial: Serial | undefined;
  private port: SerialPort | null = null;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(serial: Serial | undefined = (navigator as Navigator & { readonly serial?: Serial }).serial) {
    this.serial = serial;
  }

  get isSupported(): boolean {
    return this.serial !== undefined;
  }

  /** Looks for the printer that was chosen before. */
  async find(): Promise<boolean> {
    this.port = (await this.serial?.getPorts())?.[0] ?? null;
    return this.port !== null;
  }

  /** Must run directly from a tap. Returns false when the person closes the list of Chrome. */
  async choose(): Promise<boolean> {
    if (!this.serial) return false;
    try {
      this.port = await this.serial.requestPort({
        allowedBluetoothServiceClassIds: [serialService],
        filters: [{ bluetoothServiceClassId: serialService }],
      });
      return true;
    } catch (error) {
      if (error instanceof DOMException && error.name === 'NotFoundError') return false;
      throw new PrintFailed('failed', 'Chrome could not open the list of printers. Is Bluetooth on?');
    }
  }

  /** Sends one paper at a time (PRN-06). It works when the printer took every byte, not when paper came out. */
  send(bytes: Uint8Array): Promise<void> {
    const job = this.queue.then(() => this.sendNow(bytes));
    this.queue = job.catch(() => undefined);
    return job;
  }

  private async sendNow(bytes: Uint8Array): Promise<void> {
    const { port } = this;
    if (!port) throw new PrintFailed('failed', 'Choose the printer first');
    const opening = port.open({ baudRate: 9_600, bufferSize: 4_096 });
    try {
      await within(connectLimitMs, opening);
    } catch {
      // It may still connect later. The port is closed then, or the next paper could not open it.
      void opening.then(() => port.close()).catch(() => undefined);
      throw new PrintFailed('failed', 'The printer does not answer. Is it on and near this phone?');
    }
    let sent = 0;
    try {
      if (!port.writable) throw new Error('The printer takes nothing');
      const writer = port.writable.getWriter();
      try {
        await within(
          sendLimitMs,
          (async () => {
            for (; sent < bytes.length; sent += bytesPerPiece) {
              await writer.ready;
              await writer.write(bytes.slice(sent, sent + bytesPerPiece));
            }
          })(),
        );
      } catch (error) {
        await writer.abort().catch(() => undefined);
        throw error;
      } finally {
        writer.releaseLock();
      }
    } catch {
      throw new PrintFailed(sent === 0 ? 'failed' : 'unknown', 'The connection to the printer was lost');
    } finally {
      await within(connectLimitMs, port.close()).catch(() => undefined);
    }
  }
}

async function within<Value>(limitMs: number, work: Promise<Value>): Promise<Value> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error('It took too long')), limitMs);
  });
  try {
    return await Promise.race([work, late]);
  } finally {
    clearTimeout(timer);
  }
}
