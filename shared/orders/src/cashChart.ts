import { formatRupees, rupees, toPaisa, type Paisa } from '@ruby/business-rules';

/** The inside of the chart in its own units. It is stretched to the width of the card. */
export const chart = { width: 1000, height: 220, top: 20, bottom: 214 } as const;

/** Steps of 1, 2 or 5, so the lines behind the chart always stand for a round amount. */
export function roofFor(highest: Paisa): Paisa {
  const smallest = rupees(1000);
  if (highest <= smallest) return smallest;
  const size = 10 ** Math.floor(Math.log10(highest));
  const step = [1, 2, 5, 10].find((factor) => factor * size >= highest) ?? 10;
  return toPaisa(step * size);
}

export interface ChartPlace {
  /** Percent from the left and from the top. */
  readonly left: number;
  readonly top: number;
}

/** More money given back than taken in one hour is drawn at zero. The words still say the true amount. */
export function placesOf(amounts: readonly Paisa[], roof: Paisa): readonly ChartPlace[] {
  return amounts.map((amount, index) => ({
    left: ((index + 0.5) / amounts.length) * 100,
    top: ((chart.bottom - (Math.max(0, amount) / roof) * (chart.bottom - chart.top)) / chart.height) * 100,
  }));
}

/** A soft line through every point. It never swings above or below the two points it joins. */
export function lineThrough(places: readonly ChartPlace[]): string {
  const points = places.map(({ left, top }) => ({ x: left * 10, y: (top / 100) * chart.height }));
  return points
    .map(({ x, y }, index) => {
      const last = points[index - 1];
      if (!last) return `M${x} ${y}`;
      const middle = (last.x + x) / 2;
      return `C${middle} ${last.y} ${middle} ${y} ${x} ${y}`;
    })
    .join(' ');
}

export const withoutRs = (amount: Paisa): string => formatRupees(amount).replace('Rs ', '');
