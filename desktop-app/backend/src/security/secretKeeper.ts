/**
 * Encrypts text so that only this Windows user on this PC can read it. The Electron app provides it with
 * the async functions of `safeStorage` (ELE-16).
 */
export interface SecretKeeper {
  encrypt(text: string): Promise<Uint8Array>;
  decrypt(data: Uint8Array): Promise<string>;
}
