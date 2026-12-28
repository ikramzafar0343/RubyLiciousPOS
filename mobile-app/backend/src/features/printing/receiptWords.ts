import type { ReceiptHeading } from '@ruby/receipt';

/** The approved words of the receipt. The words that a counter has in its settings are not synced. */
export const receiptWords: ReceiptHeading = {
  name: 'Ruby Licious',
  tagline: 'We serve better',
  address: '',
  phone: '0300-4000557',
  instagram: '@ruby_licious',
  message: 'Free delivery',
};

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
