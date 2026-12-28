import { RuleError } from '../ruleError.ts';

const karachiDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Karachi',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/**
 * The business day a sale belongs to, as YYYY-MM-DD in Pakistan time.
 * With a day end of 240 minutes (4 am), a sale at 1 am belongs to the day before.
 */
export function businessDate(instant: Date, dayEndMinutes: number): string {
  if (!Number.isInteger(dayEndMinutes) || dayEndMinutes < 0 || dayEndMinutes >= 720) {
    throw new RuleError('dayEndInvalid', 'The day must end between 12:00 am and 11:59 am');
  }
  if (Number.isNaN(instant.getTime())) throw new RuleError('timeInvalid', 'The time is not valid');
  return karachiDate.format(new Date(instant.getTime() - dayEndMinutes * 60_000));
}

const minuteMs = 60_000;
/** Pakistan is five hours ahead of UTC all year. */
const karachiOffset = '+05:00';

/** The first instant of a business day, and the first instant after it. */
export function businessDayRange(date: string, dayEndMinutes: number): { readonly start: Date; readonly end: Date } {
  const start = new Date(Date.parse(`${date}T00:00:00.000${karachiOffset}`) + dayEndMinutes * minuteMs);
  if (Number.isNaN(start.getTime()) || businessDate(start, dayEndMinutes) !== date) {
    throw new RuleError('dateInvalid', 'The date is not valid');
  }
  return { start, end: new Date(start.getTime() + 24 * 60 * minuteMs) };
}

/** The business date some days before another one. */
export function daysBefore(date: string, days: number): string {
  const noon = Date.parse(`${date}T12:00:00.000Z`);
  if (Number.isNaN(noon)) throw new RuleError('dateInvalid', 'The date is not valid');
  return new Date(noon - days * 24 * 60 * minuteMs).toISOString().slice(0, 10);
}
