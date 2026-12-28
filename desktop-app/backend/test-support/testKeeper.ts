import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import type { SecretKeeper } from '../src/security/secretKeeper.ts';

/** Real encryption with a key that lives only in this test. The app uses Windows for this instead. */
export function createTestKeeper(): SecretKeeper {
  const key = randomBytes(32);
  return {
    encrypt: (text) => {
      const nonce = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', key, nonce);
      const data = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
      return Promise.resolve(Buffer.concat([nonce, cipher.getAuthTag(), data]));
    },
    decrypt: (stored) => {
      const data = Buffer.from(stored);
      const cipher = createDecipheriv('aes-256-gcm', key, data.subarray(0, 12)).setAuthTag(data.subarray(12, 28));
      return Promise.resolve(Buffer.concat([cipher.update(data.subarray(28)), cipher.final()]).toString('utf8'));
    },
  };
}
