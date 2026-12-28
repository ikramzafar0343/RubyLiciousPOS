import { createUuidV7, RuleError } from '@ruby/business-rules';
import { write } from '@ruby/mobile-database';
import { firstReceiptWords } from '../printing/receiptWords.ts';

/** The business day ends at 04:00 until a cloud says something else, as on a counter that works alone. */
const dayEndMinutes = 4 * 60;
/** D and M are given by the cloud. I, L and O look like numbers on a receipt. */
const seriesLetters = 'ABCEFGHJKNPQRSTUVWXYZ';

/** Starts selling on this phone without a cloud. Every change is kept in the outbox, so a cloud can get it later. */
export function startAlone(database: IDBDatabase, now: Date): Promise<void> {
  return write(database, async (tables) => {
    if (await tables.setting('device')) throw new RuleError('setupNotPossible', 'This phone is already set up');
    await tables.saveSetting('device', {
      deviceId: createUuidV7(now),
      numberSeries: chooseSeries(),
      dayEndMinutes,
      restaurantName: firstReceiptWords.name,
      isAlone: true,
    });
  });
}

/** By chance, because nobody can say which series the counter has. The cloud refuses one that is in use. */
function chooseSeries(): string {
  const [letter = 0, number = 0] = crypto.getRandomValues(new Uint32Array(2));
  return `${seriesLetters[letter % seriesLetters.length] ?? 'A'}${(number % 99) + 1}`;
}
