import { safeStorage } from 'electron';
import type { SecretKeeper } from '../security/secretKeeper.ts';

/** Windows encrypts the device login for this Windows user only (ELE-16, ELE-17). */
export const windowsKeeper: SecretKeeper = {
  encrypt: async (text) => {
    await requireEncryption();
    return safeStorage.encryptStringAsync(text);
  },
  decrypt: async (data) => {
    await requireEncryption();
    const { result } = await safeStorage.decryptStringAsync(Buffer.from(data));
    return result;
  },
};

async function requireEncryption(): Promise<void> {
  if (!(await safeStorage.isAsyncEncryptionAvailable())) {
    throw new Error('Windows cannot encrypt the login of this PC');
  }
}
