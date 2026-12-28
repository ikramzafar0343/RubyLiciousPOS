/** The manager's PIN was wrong or is locked. The screen shows how long to wait. */
export class PinRefused extends Error {
  readonly code: 'pinWrong' | 'locked';
  readonly waitSeconds: number;

  constructor(code: 'pinWrong' | 'locked', waitSeconds: number) {
    super(waitSeconds > 0 ? 'Too many wrong PINs' : 'That is not the right PIN');
    this.name = 'PinRefused';
    this.code = code;
    this.waitSeconds = waitSeconds;
  }
}
