'use client';

import { useId, useState, type ReactElement } from 'react';
import { formatRupees, toPaisa } from '@ruby/business-rules';
import type { Dashboard, DashboardPeriod } from '@ruby/mobile-backend/bridge';
import { classNames, HatPattern } from '@ruby/design';
import { chart, hourOf, lineThrough, placesOf, roofFor, weekdayOf, withoutRs } from '@ruby/orders';
import styles from './CashChart.module.css';

interface CashChartProps {
  readonly dashboard: Dashboard;
  readonly period: DashboardPeriod;
  readonly onPeriod: (period: DashboardPeriod) => void;
}

const periods = [
  ['today', 'Today'],
  ['week', '7 days'],
] as const;
/** So many names fit under the chart on the narrowest phone. */
const mostNames = 7;

export function CashChart({ dashboard, period, onPeriod }: CashChartProps): ReactElement {
  const { points, cashPaisa } = dashboard;
  const fillId = useId();
  const [chosen, setChosen] = useState<number | null>(null);
  const isToday = dashboard.period === 'today';
  const amounts = points.map((point) => point.cashPaisa);
  const highest = toPaisa(Math.max(0, ...amounts));
  const roof = roofFor(highest);
  const places = placesOf(amounts, roof);
  const line = lineThrough(places);
  // Without a finger on the chart the best hour or day is shown.
  const at = Math.min(chosen ?? amounts.indexOf(highest), points.length - 1);
  const place = places[at];
  const nameOf = (index: number): string => {
    const startsAt = points[index]?.startsAt ?? '';
    return isToday ? hourOf(startsAt) : weekdayOf(startsAt);
  };
  const middleOf = (index: number): number => (places[index]?.left ?? 0) * 10;
  const edge = places[0]?.left ?? 0;
  const nameEvery = Math.ceil(points.length / mostNames);

  return (
    <section aria-label="Cash taken" className={styles['card']}>
      <HatPattern />
      <div className={styles['top']}>
        <p className={styles['help']}>{isToday ? 'Cash taken today, by hour' : 'Cash taken in the last 7 days'}</p>
        <p className={styles['sum']}>{formatRupees(cashPaisa)}</p>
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
      <div className={styles['chart']}>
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
              className={classNames(styles['tip'], place.top > 55 && styles['tipAbove'])}
              style={{ left: `${Math.min(84, Math.max(16, place.left))}%`, top: `${place.top}%` }}
            >
              {nameOf(at)}
              <b className={styles['tipSum']}>{formatRupees(amounts[at] ?? toPaisa(0))}</b>
            </span>
          </div>
        )}
        <div aria-hidden="true" className={styles['names']}>
          {points.map(({ startsAt }, index) => (
            <span
              key={startsAt}
              className={classNames(styles['name'], index === at && highest > 0 && styles['nameOn'])}
            >
              {index % nameEvery === 0 ? nameOf(index).replace(' ', '') : ''}
            </span>
          ))}
        </div>
        {/* A finger can glide over the whole chart, which narrow buttons for each hour would not allow. */}
        <input
          type="range"
          aria-label={isToday ? 'Hour' : 'Day'}
          aria-valuetext={`${nameOf(at)}, ${formatRupees(amounts[at] ?? toPaisa(0))}`}
          min={0}
          max={points.length - 1}
          value={at}
          onChange={(event) => setChosen(Number(event.target.value))}
          className={styles['finger']}
          style={{ left: `calc(${edge}% - 22px)`, width: `calc(${100 - 2 * edge}% + 44px)` }}
        />
      </div>
      {highest === 0 && <p className={styles['none']}>No cash taken {isToday ? 'today' : 'in these 7 days'} yet.</p>}
    </section>
  );
}
