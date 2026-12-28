import { RuleError } from '@ruby/business-rules';
import { write, type ReceiptWords, type Staff, type Transaction } from '@ruby/mobile-database';
import { authorise, logActivity } from '../staff/approval.ts';

/** The approved words of the receipt, until a manager changes them on this device. They are not synced. */
export const firstReceiptWords: ReceiptWords = {
  name: 'Ruby Licious',
  tagline: 'We serve better',
  address: '',
  phone: '0300-4000557',
  instagram: '@ruby_licious',
  message: 'Free delivery',
};

export const readReceiptWords = async (tables: Transaction): Promise<ReceiptWords> =>
  (await tables.setting('receiptWords')) ?? firstReceiptWords;

/** The longest text of each field, as on the counter. */
const limits: Readonly<Record<keyof ReceiptWords, number>> = {
  name: 40,
  tagline: 60,
  address: 120,
  phone: 40,
  instagram: 40,
  message: 60,
};

export const saveReceiptWords = (database: IDBDatabase, words: ReceiptWords, staff: Staff, now: Date): Promise<void> =>
  write(database, async (tables) => {
    const { staffId: recordId } = staff;
    const asked = { action: 'manageSettings', recordId, reason: null, detail: words.name } as const;
    await authorise(tables, { staff, manager: null }, asked, now);
    const isTooLong = Object.entries(limits).some(
      ([field, limit]) => words[field as keyof ReceiptWords].length > limit,
    );
    if (words.name === '' || isTooLong) throw new RuleError('wordsInvalid', 'These words do not fit on the receipt');
    await tables.saveSetting('receiptWords', words);
    await logActivity(tables, staff, 'receiptChanged', recordId, words.name, now);
  });

/** The restaurant is in Pakistan, whatever the clock settings of the phone are. */
const timeFormat = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
  timeZone: 'Asia/Karachi',
});
export const paperTime = (instant: string): string => timeFormat.format(new Date(instant));
