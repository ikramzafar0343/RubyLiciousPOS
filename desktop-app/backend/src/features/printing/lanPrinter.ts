import { connect, type Socket } from 'node:net';
import {
  askIfFinished,
  askStatus,
  isFinishedAnswer,
  isStatusAnswer,
  readFault,
  statusQuestions,
  type PrinterFault,
} from '@ruby/receipt';
import { connectLimitMs, sendLimitMs, type Printer, type PrintResult } from './printer.ts';

export interface LanTimes {
  readonly connectMs: number;
  readonly sendMs: number;
  /** How long a printer may think about one status question. Many low-cost models never answer. */
  readonly answerMs: number;
  /** How long to wait for "finished" after everything was sent. */
  readonly finishMs: number;
}

const usualTimes: LanTimes = { connectMs: connectLimitMs, sendMs: sendLimitMs, answerMs: 700, finishMs: 8_000 };

/** A printer with its own network address. A new connection for each paper leaves nothing over from the last one. */
export function lanPrinter(place: { host: string; port: number }, times: LanTimes = usualTimes): Printer {
  return {
    print: async (bytes) => {
      const socket = await open(place, times.connectMs);
      if (!socket) return { kind: 'notSent', problem: 'notReachable' };
      const line = new Line(socket);
      try {
        return await printOver(line, bytes, times);
      } finally {
        // Many printers take only one connection, so this one is closed before the next paper.
        await line.close(times.answerMs);
      }
    },
  };
}

async function printOver(line: Line, bytes: Uint8Array, times: LanTimes): Promise<PrintResult> {
  const before = await readStatus(line, times.answerMs);
  if (before.fault) return { kind: 'notSent', problem: before.fault };
  if (line.isLost()) return { kind: 'notSent', problem: 'notReachable' };
  if (!(await line.send(bytes, times.sendMs))) {
    return { kind: 'unknown', problem: line.isLost() ? 'connectionLost' : 'tooSlow' };
  }
  // Silence means that the status is not available. It never means "printed" (PRN-14).
  if (!before.isAnswering) return line.end(times.answerMs);
  const isFinished = await line.ask(askIfFinished, isFinishedAnswer, times.finishMs);
  if (isFinished !== null) return { kind: 'confirmed' };
  const after = await readStatus(line, times.answerMs);
  if (after.fault) return { kind: 'unknown', problem: after.fault };
  return after.isAnswering ? { kind: 'sent' } : { kind: 'unknown', problem: 'connectionLost' };
}

/** Asks one question at a time, and sends nothing more until the answer is here (PRN-13). */
async function readStatus(
  line: Line,
  answerMs: number,
): Promise<{ readonly isAnswering: boolean; readonly fault: PrinterFault | null }> {
  let fault: PrinterFault | null = null;
  for (const question of statusQuestions) {
    const answer = await line.ask(askStatus(question), isStatusAnswer, answerMs);
    if (answer === null) return { isAnswering: false, fault: null };
    const found = readFault(question, answer);
    // "Offline" is only the general word. The next answers say why.
    if (found && (fault === null || fault === 'offline')) fault = found;
  }
  return { isAnswering: true, fault };
}

function open(place: { host: string; port: number }, limitMs: number): Promise<Socket | null> {
  return new Promise((resolve) => {
    const socket = connect({ ...place, noDelay: true });
    const finish = (isOpen: boolean): void => {
      clearTimeout(timer);
      socket.off('error', refuse);
      if (!isOpen) socket.destroy();
      resolve(isOpen ? socket : null);
    };
    const refuse = (): void => finish(false);
    const timer = setTimeout(refuse, limitMs);
    socket.once('error', refuse);
    socket.once('connect', () => finish(true));
  });
}

/** The open connection to the printer. */
class Line {
  private isGone = false;
  private isBroken = false;
  private readonly socket: Socket;
  private listener: ((byte: number) => void) | null = null;
  private onLost: (() => void) | null = null;

  constructor(socket: Socket) {
    this.socket = socket;
    const lose = (): void => {
      this.isGone = true;
      this.onLost?.();
    };
    socket.on('error', () => {
      this.isBroken = true;
      lose();
    });
    socket.on('close', lose);
    socket.on('data', (bytes) => {
      for (const byte of bytes) this.listener?.(byte);
    });
  }

  isLost(): boolean {
    return this.isGone;
  }

  /** The first fitting answer, or null after the limit. */
  ask(question: Uint8Array, isAnswer: (byte: number) => boolean, limitMs: number): Promise<number | null> {
    return this.wait<number | null>(limitMs, null, (finish) => {
      this.listener = (byte) => {
        if (isAnswer(byte)) finish(byte);
      };
      this.socket.write(question);
    });
  }

  /** True when every byte was handed over in time. */
  send(bytes: Uint8Array, limitMs: number): Promise<boolean> {
    return this.wait(limitMs, false, (finish) => {
      this.socket.write(bytes, (error) => finish(!error));
    });
  }

  /** Says goodbye and sees if the connection breaks instead. Many printers simply keep it open. */
  async end(limitMs: number): Promise<PrintResult> {
    await this.close(limitMs);
    return this.isBroken ? { kind: 'unknown', problem: 'connectionLost' } : { kind: 'sent' };
  }

  async close(limitMs: number): Promise<void> {
    await this.wait(limitMs, null, () => this.socket.end());
    this.socket.destroy();
  }

  private wait<Value>(limitMs: number, otherwise: Value, begin: (finish: (value: Value) => void) => void) {
    return new Promise<Value>((resolve) => {
      const finish = (value: Value): void => {
        clearTimeout(timer);
        this.listener = null;
        this.onLost = null;
        resolve(value);
      };
      const timer = setTimeout(() => finish(otherwise), limitMs);
      if (this.isGone) {
        finish(otherwise);
        return;
      }
      this.onLost = () => finish(otherwise);
      begin(finish);
    });
  }
}
