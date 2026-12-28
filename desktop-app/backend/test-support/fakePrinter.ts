import { createServer, type Server, type Socket } from 'node:net';
import type { AddressInfo } from 'node:net';

export type PrinterMood =
  /** Answers every question and prints. */
  | 'ready'
  /** Prints, but knows no status questions, like many low-cost models. */
  | 'silent'
  | 'paperOut'
  /** The paper ends in the middle of a job. */
  | 'paperEnds'
  /** The cable is pulled out in the middle of a job. */
  | 'breaks';

/** A network printer for tests. It really listens, reads ESC/POS bytes and keeps what it printed. */
export class FakePrinter {
  mood: PrinterMood = 'ready';
  /** One entry for each connection that sent more than questions. */
  readonly jobs: Buffer[] = [];
  mostAtOnce = 0;
  private open = 0;
  private readonly server: Server;

  private constructor(server: Server) {
    this.server = server;
    server.on('connection', (socket) => this.serve(socket));
  }

  static async start(port = 0): Promise<FakePrinter> {
    const server = createServer();
    await new Promise<void>((resolve) => server.listen(port, '127.0.0.1', resolve));
    return new FakePrinter(server);
  }

  get port(): number {
    return (this.server.address() as AddressInfo).port;
  }

  get address(): string {
    return `127.0.0.1:${this.port}`;
  }

  stop(): Promise<void> {
    return new Promise((resolve) => this.server.close(() => resolve()));
  }

  /** The letters of one job, without the commands around them. */
  words(index: number): string {
    return (this.jobs.at(index) ?? Buffer.alloc(0)).toString('latin1').replace(/[^\x20-\x7E\n]/g, '~');
  }

  private serve(socket: Socket): void {
    this.open += 1;
    this.mostAtOnce = Math.max(this.mostAtOnce, this.open);
    let job = -1;
    socket.on('error', () => socket.destroy());
    socket.on('close', () => (this.open -= 1));
    socket.on('data', (bytes) => {
      const isStatus = bytes[0] === 0x10 && bytes[1] === 0x04 && bytes.length === 3;
      if (isStatus) {
        this.answerStatus(socket, bytes[2] ?? 0, job >= 0);
        return;
      }
      if (this.mood === 'breaks') {
        socket.resetAndDestroy();
        return;
      }
      const isAsking = bytes.subarray(-3).equals(Buffer.of(0x1d, 0x72, 1));
      const content = isAsking ? bytes.subarray(0, -3) : bytes;
      if (content.length > 0) {
        if (job < 0) job = this.jobs.push(Buffer.alloc(0)) - 1;
        this.jobs[job] = Buffer.concat([this.jobs[job] ?? Buffer.alloc(0), content]);
      }
      if (isAsking && this.mood === 'ready') socket.write(Buffer.of(0));
    });
  }

  private answerStatus(socket: Socket, question: number, isAfterJob: boolean): void {
    if (this.mood === 'silent') return;
    const isOut = this.mood === 'paperOut' || (this.mood === 'paperEnds' && isAfterJob);
    const outAnswers: Readonly<Record<number, number>> = { 1: 0x1a, 2: 0x32, 3: 0x12, 4: 0x72 };
    socket.write(Buffer.of(isOut ? (outAnswers[question] ?? 0x12) : 0x12));
  }
}
