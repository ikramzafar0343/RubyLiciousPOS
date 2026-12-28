import { businessDate, businessDayRange, daysBefore, toPaisa, type Paisa } from '@ruby/business-rules';
import type { OrderType } from '@ruby/contracts';
import {
  countOrders,
  readCash,
  readDevice,
  readMostOrdered,
  type OrderedItem,
  type Transaction,
} from '@ruby/mobile-database';
import type { StageCount } from '@ruby/orders';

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
  /** Today's orders and every open order. */
  readonly counts: readonly StageCount[];
}

const hourMs = 3_600_000;
const daysInWeek = 7;
/** The chart always shows 10 am to 10 pm, and other hours only when they had sales. */
const usualHours = { first: 10, last: 22 };

/** Every number comes from the saved payments, refunds and orders of this phone, as on the counter. */
export async function readDashboard(tables: Transaction, period: DashboardPeriod, now: Date): Promise<Dashboard> {
  const { dayEndMinutes } = await readDevice(tables);
  const today = businessDate(now, dayEndMinutes);
  const firstDay = period === 'today' ? today : daysBefore(today, daysInWeek - 1);
  const { start } = businessDayRange(firstDay, dayEndMinutes);
  const { end } = businessDayRange(today, dayEndMinutes);
  const facts = await readCash(tables, start.toISOString(), end.toISOString());

  const stepMs = period === 'today' ? hourMs : 24 * hourMs;
  const cash = new Array<number>((end.getTime() - start.getTime()) / stepMs).fill(0);
  const byType: Record<OrderType, number> = { dine_in: 0, takeaway: 0, delivery: 0 };
  for (const { at, orderType, amountPaisa } of facts) {
    const step = Math.floor((Date.parse(at) - start.getTime()) / stepMs);
    cash[step] = (cash[step] ?? 0) + amountPaisa;
    byType[orderType] += amountPaisa;
  }
  const points = cash.map((amount, step) => ({
    startsAt: new Date(start.getTime() + step * stepMs).toISOString(),
    cashPaisa: toPaisa(amount),
  }));
  return {
    period,
    cashPaisa: toPaisa(cash.reduce((sum, amount) => sum + amount, 0)),
    points: period === 'today' ? trimHours(points) : points,
    byType: {
      dine_in: toPaisa(byType.dine_in),
      takeaway: toPaisa(byType.takeaway),
      delivery: toPaisa(byType.delivery),
    },
    mostOrdered: await readMostOrdered(tables, firstDay, today, 5),
    counts: await countOrders(tables, today),
  };
}

function trimHours(points: readonly CashPoint[]): CashPoint[] {
  const karachiHour = (point: CashPoint): number => (new Date(point.startsAt).getUTCHours() + 5) % 24;
  const isShown = (point: CashPoint): boolean =>
    point.cashPaisa !== 0 || (karachiHour(point) >= usualHours.first && karachiHour(point) <= usualHours.last);
  return points.slice(points.findIndex(isShown), points.findLastIndex(isShown) + 1);
}
