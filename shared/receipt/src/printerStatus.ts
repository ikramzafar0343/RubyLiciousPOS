/** Why a printer cannot print now. */
export type PrinterFault = 'coverOpen' | 'paperOut' | 'printerError' | 'offline';

/** `DLE EOT n`: printer, reason for being offline, error, paper. The printer answers each with one byte (PRN-13). */
export const statusQuestions = [1, 2, 3, 4] as const;
export type StatusQuestion = (typeof statusQuestions)[number];
export const askStatus = (question: StatusQuestion): Uint8Array => Uint8Array.of(0x10, 0x04, question);

/** `GS r 1`. The printer answers only after it has worked through everything sent before. */
export const askIfFinished = Uint8Array.of(0x1d, 0x72, 1);

/** Two fixed bits tell a real-time answer from every other byte. */
export const isStatusAnswer = (byte: number): boolean => (byte & 0x93) === 0x12;
export const isFinishedAnswer = (byte: number): boolean => (byte & 0x90) === 0;

/** Null when this answer shows no fault. */
export function readFault(question: StatusQuestion, answer: number): PrinterFault | null {
  const has = (bits: number): boolean => (answer & bits) !== 0;
  switch (question) {
    case 1:
      return has(0x08) ? 'offline' : null;
    case 2:
      if (has(0x04)) return 'coverOpen';
      if (has(0x20)) return 'paperOut';
      return has(0x40) ? 'printerError' : null;
    case 3:
      return has(0x68) ? 'printerError' : null;
    case 4:
      return has(0x60) ? 'paperOut' : null;
  }
}
