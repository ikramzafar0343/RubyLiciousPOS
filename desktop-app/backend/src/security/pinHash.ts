import { pbkdf2, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { phonePinHashSettings, pinHashSettings, type SavedPin } from '@ruby/contracts';

const { cost, blockSize, parallelization, hashBytes, saltBytes } = pinHashSettings;
const options = { N: cost, r: blockSize, p: parallelization, maxmem: 256 * cost * blockSize };
let queue: Promise<unknown> = Promise.resolve();

/** Slow on purpose (SEC-07). Runs outside the main thread, one at a time, because each needs 128 MB. */
function runScrypt(pin: string, salt: Buffer): Promise<Buffer> {
  const result = queue.then(
    () =>
      new Promise<Buffer>((resolve, reject) => {
        scrypt(pin, salt, hashBytes, options, (error, hash) => {
          if (error) reject(error);
          else resolve(hash);
        });
      }),
  );
  queue = result.catch(() => undefined);
  return result;
}

export async function hashPin(pin: string): Promise<SavedPin> {
  const salt = randomBytes(saltBytes);
  return { salt: salt.toString('hex'), hash: (await runScrypt(pin, salt)).toString('hex') };
}

/** The second hash of a new PIN, which only phones check. A browser cannot run scrypt. */
export function hashPhonePin(pin: string): Promise<SavedPin> {
  const salt = randomBytes(phonePinHashSettings.saltBytes);
  return new Promise((resolve, reject) => {
    pbkdf2(pin, salt, phonePinHashSettings.rounds, phonePinHashSettings.hashBytes, 'sha256', (error, hash) => {
      if (error) reject(error);
      else resolve({ salt: salt.toString('hex'), hash: hash.toString('hex') });
    });
  });
}

export async function isPinRight(pin: string, saved: SavedPin): Promise<boolean> {
  const hash = await runScrypt(pin, Buffer.from(saved.salt, 'hex'));
  return timingSafeEqual(hash, Buffer.from(saved.hash, 'hex'));
}
