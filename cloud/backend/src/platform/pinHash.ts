import { scrypt, timingSafeEqual } from 'node:crypto';
import { pinHashSettings } from '@ruby/contracts';

const { cost, blockSize, parallelization, hashBytes } = pinHashSettings;
const options = { N: cost, r: blockSize, p: parallelization, maxmem: 256 * cost * blockSize };
let queue: Promise<unknown> = Promise.resolve();

/** One check uses 128 MB, so checks run one after another however many requests arrive. */
export function isPinRight(pin: string, salt: Buffer, hash: Buffer): Promise<boolean> {
  const check = queue.then(
    () =>
      new Promise<boolean>((resolve, reject) => {
        scrypt(pin, salt, hashBytes, options, (error, found) => {
          if (error) reject(error);
          else resolve(timingSafeEqual(found, hash));
        });
      }),
  );
  queue = check.catch(() => undefined);
  return check;
}
