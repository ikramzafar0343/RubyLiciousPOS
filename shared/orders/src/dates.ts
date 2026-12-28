/** The restaurant is in Pakistan, whatever the clock settings of the device are. */
const timeZone = 'Asia/Karachi';
const timeFormat = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone });
const hourFormat = new Intl.DateTimeFormat('en-US', { hour: 'numeric', timeZone });
const dayFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone });
const plainDayFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/** Such as "3:51 pm". */
export const timeOf = (instant: string): string => timeFormat.format(new Date(instant)).toLowerCase();
export const hourOf = (instant: string): string => hourFormat.format(new Date(instant)).toLowerCase();
export const dayOf = (instant: string): string => dayFormat.format(new Date(instant));

/** A business date, such as "2026-12-28", as "Today" or "28 Dec". */
export const businessDay = (date: string, today: string | null): string =>
  date === today ? 'Today' : plainDayFormat.format(new Date(`${date}T00:00:00Z`));

const weekdayFormat = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone });
/** Such as "Mon". */
export const weekdayOf = (instant: string): string => weekdayFormat.format(new Date(instant));
