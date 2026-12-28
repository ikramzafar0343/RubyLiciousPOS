import { addPaisa, businessDate, businessDayRange, daysBefore, toPaisa, type Paisa } from '@ruby/business-rules';
import type { OrderType } from '@ruby/contracts';
import {
  readCashByType,
  readDevice,
  readMostOrdered,
  type OrderedItem,
  type SqliteDatabase,
} from '@ruby/desktop-database';

export type DashboardPeriod = 'today' | 'week';

export interface CashPoint {
  /** The first instant of this hour or business day. */
  readonly startsAt: string;
  readonly cashPaisa: Paisa;
}

export interface Dashboard {
  readonly period: DashboardPeriod;
  readonly cashPaisa: Paisa;
  readonly points: readonly CashPoint[];
  readonly byType: Readonly<Record<OrderType, Paisa>>;
  readonly mostOrdered: readonly OrderedItem[];
}

const hourMs = 3_600_000;
const daysInWeek = 7;
/** The chart always shows 10 am to 10 pm, and other hours only when they had sales. */
const usualHours = { first: 10, last: 22 };

/** Every number comes from the saved payments, refunds and orders of this PC. */
export function readDashboard(database: SqliteDatabase, period: DashboardPeriod, now: Date): Dashboard {
  const { dayEndMinutes } = readDevice(database);
  const today = businessDate(now, dayEndMinutes);
  const firstDay = period === 'today' ? today : daysBefore(today, daysInWeek - 1);
  const start = businessDayRange(firstDay, dayEndMinutes).start;
  const { end } = businessDayRange(today, dayEndMinutes);
  const byType: Record<OrderType, Paisa> = { dine_in: toPaisa(0), takeaway: toPaisa(0), delivery: toPaisa(0) };
  for (const row of readCashByType(database, start.toISOString(), end.toISOString())) {
    byType[row.orderType] = row.cashPaisa;
  }
  const all = readPoints(database, start, end, period === 'today' ? hourMs : 24 * hourMs);
  return {
    period,
    cashPaisa: addPaisa(byType.dine_in, byType.takeaway, byType.delivery),
    points: period === 'today' ? trimHours(all) : all,
    byType,
    mostOrdered: readMostOrdered(database, firstDay, today, 5),
  };
}

function readPoints(database: SqliteDatabase, start: Date, end: Date, stepMs: number): CashPoint[] {
  const points: CashPoint[] = [];
  for (let from = start.getTime(); from < end.getTime(); from += stepMs) {
    const startsAt = new Date(from).toISOString();
    const rows = readCashByType(database, startsAt, new Date(from + stepMs).toISOString());
    points.push({ startsAt, cashPaisa: addPaisa(...rows.map((row) => row.cashPaisa)) });
  }
  return points;
}

function trimHours(points: readonly CashPoint[]): CashPoint[] {
  const karachiHour = (point: CashPoint): number => (new Date(point.startsAt).getUTCHours() + 5) % 24;
  const isShown = (point: CashPoint): boolean =>
    point.cashPaisa !== 0 || (karachiHour(point) >= usualHours.first && karachiHour(point) <= usualHours.last);
  const last = points.length - 1 - [...points].reverse().findIndex(isShown);
  return points.slice(points.findIndex(isShown), last + 1);
}
