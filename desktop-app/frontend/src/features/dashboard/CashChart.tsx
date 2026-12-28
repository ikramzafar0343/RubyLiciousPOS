'use client';

import { useId, useState, type ReactElement } from 'react';
import { formatRupees, toPaisa } from '@ruby/business-rules';
import type { Dashboard, DashboardPeriod } from '@ruby/desktop-backend/bridge';
import { classNames, HatPattern } from '@ruby/design';
import { hourOf, weekdayOf } from '@/shared/format/dates';
import styles from './CashChart.module.css';
import { chart, lineThrough, placesOf, roofFor, withoutRs } from './chartMath';

interface CashChartProps {
  readonly dashboard: Dashboard;
  readonly period: DashboardPeriod;
  readonly onPeriod: (period: DashboardPeriod) => void;
}

const periods = [
  ['today', 'Today'],
  ['week', '7 days'],
] as const;

export function CashChart({ dashboard, period, onPeriod }: CashChartProps): ReactElement {
  const { points, cashPaisa } = dashboard;
  const fillId = useId();
  const [chosen, setChosen] = useState<string | null>(null);
  const isToday = dashboard.period === 'today';
  const amounts = points.map((point) => point.cashPaisa);
  const highest = toPaisa(Math.max(0, ...amounts));
  const roof = roofFor(highest);
  const places = placesOf(amounts, roof);
  const line = lineThrough(places);
  const pointed = points.findIndex((point) => point.startsAt === chosen);
  // Without a finger or a mouse on the chart the best hour or day is shown.
  const at = pointed >= 0 ? pointed : amounts.indexOf(highest);
  const place = places[at];
  const nameOf = (startsAt: string): string => (isToday ? hourOf(startsAt) : weekdayOf(startsAt));
  const middleOf = (index: number): number => (places[index]?.left ?? 0) * 10;

  return (
    <section aria-label="Cash taken" className={styles['card']}>
      <HatPattern />
      <div className={styles['top']}>
        <div className={styles['words']}>
          <p className={styles['help']}>{isToday ? 'Cash taken today, by hour' : 'Cash taken in the last 7 days'}</p>
          <p className={styles['sum']}>{formatRupees(cashPaisa)}</p>
        </div>
        <div role="group" aria-label="Period" className={styles['periods']}>
          {periods.map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={period === value}
              onClick={() => onPeriod(value)}
              className={classNames(styles['period'], period === value && styles['periodOn'])}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className={styles['chart']} onMouseLeave={() => setChosen(null)}>
        <p className={styles['roof']}>{withoutRs(roof)}</p>
        <p className={styles['half']}>{withoutRs(toPaisa(roof / 2))}</p>
        <svg
          aria-hidden="true"
          viewBox={`0 0 ${chart.width} ${chart.height}`}
          preserveAspectRatio="none"
          className={styles['drawing']}
        >
          <defs>
            <linearGradient id={fillId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="var(--gold)" stopOpacity="0.42" />
              <stop offset="1" stopColor="var(--gold)" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path
            d={`${line} L${middleOf(points.length - 1)} ${chart.height} L${middleOf(0)} ${chart.height} Z`}
            fill={`url(#${fillId})`}
          />
          <path d={line} className={styles['line']} />
        </svg>
        {place && highest > 0 && (
          <div aria-hidden="true" className={styles['marks']}>
            <span className={styles['dot']} style={{ left: `${place.left}%`, top: `${place.top}%` }} />
            <span
              className={classNames(styles['tip'], place.top > 60 && styles['tipAbove'])}
              style={{ left: `${Math.min(92, Math.max(8, place.left))}%`, top: `${place.top}%` }}
            >
              {nameOf(points[at]?.startsAt ?? '')}
              <b className={styles['tipSum']}>{formatRupees(amounts[at] ?? toPaisa(0))}</b>
            </span>
          </div>
        )}
        <div className={styles['hits']}>
          {points.map(({ startsAt, cashPaisa: amount }, index) => (
            <button
              key={startsAt}
              type="button"
              aria-label={`${nameOf(startsAt)}, ${formatRupees(amount)}`}
              onMouseEnter={() => setChosen(startsAt)}
              onFocus={() => setChosen(startsAt)}
              onClick={() => setChosen(startsAt)}
              className={classNames(styles['hit'], index === at && highest > 0 && styles['hitOn'])}
            >
              {nameOf(startsAt)}
            </button>
          ))}
        </div>
      </div>
      {highest === 0 && <p className={styles['none']}>No cash taken {isToday ? 'today' : 'in these 7 days'} yet.</p>}
    </section>
  );
}
