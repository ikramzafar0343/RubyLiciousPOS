interface CloudAnswer {
  readonly kind: 'refused' | 'unknown';
  readonly code: string;
  readonly retryAfterSeconds: number;
}

const words: Readonly<Record<string, string>> = {
  setupCodeInvalid: 'This setup code is not valid any more. Ask for a new one.',
  deviceIdUsed: 'This backup is already in use. Tell your support person.',
  staffInCloud: 'This cloud already has a staff list, so it is in use by another PC. Use a new, empty cloud.',
  staffNotAllowed: 'Only a manager can do this.',
  pinWrong: 'That is not the right PIN.',
  pinLocked: 'Too many wrong PINs. Wait a little and try again.',
  staffListChanged: 'The staff list was changed on another device. Close this and open it again.',
  staffListFull: 'The staff list is full.',
  pinMissing: 'This person needs a new PIN.',
  lastManager: 'Keep at least one manager who can sign in.',
  firstMustBeManager: 'The first person must be a manager.',
  tooManyRequests: 'Too many tries. Wait a little and try again.',
};

/** Says in plain words why the cloud did not do something. */
export function cloudProblemText({ kind, code, retryAfterSeconds }: CloudAnswer): string {
  const known = words[code];
  if (known !== undefined) return retryAfterSeconds > 0 ? `${known} (${retryAfterSeconds} seconds)` : known;
  return kind === 'unknown'
    ? 'No clear answer from the cloud. Check the internet and try again. Nothing is added twice.'
    : `The cloud did not accept this (${code}).`;
}
