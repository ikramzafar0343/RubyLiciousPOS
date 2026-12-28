import type { ReactElement } from 'react';

const paths = {
  sale: 'M3 9.5a2.5 2.5 0 0 1 2.5-2.5h11A2.5 2.5 0 0 1 19 9.5V10H3ZM3 13.5H19M4 17h14v.5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2Z',
  orders: 'M5 3.5h12v15.5l-2.4-1.6L12.8 19 11 17.4 9.2 19l-1.8-1.6L5 19ZM8 8h6M8 11.5h6',
  products: 'M4 4h6v6H4ZM12.5 4h6v6h-6ZM4 12.5h6v6H4ZM12.5 12.5h6v6h-6Z',
  stock: 'M3.5 7.5 11 3.5l7.5 4v8l-7.5 4-7.5-4ZM3.5 7.5 11 11.5l7.5-4M11 11.5v8',
  dashboard: 'M4 18.5h14.5M6 15v-4M11 15V5M16 15V8.5',
  shift: 'M3.5 7h15v10h-15ZM11 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM6 9.5v5M16 9.5v5',
  settings:
    'M4 6.5h8M16 6.5h2M4 15.5h2M10 15.5h8M14 8.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM8 17.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z',
  staff: 'M11 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM4 18.5c.6-3.4 3.4-5 7-5s6.4 1.6 7 5',
  activity: 'M11 18.5a7.5 7.5 0 1 0 0-15 7.5 7.5 0 0 0 0 15ZM11 7v4.2l3 1.8',
  menu: 'M4 6.5h14M4 11h14M4 15.5h9',
  lock: 'M6 10h10v8.5H6ZM8 10V7.5a3 3 0 0 1 6 0V10',
  held: 'M8 6v10M14 6v10',
  kitchen: 'M11 3.5c.6 3 4.5 4.8 4.5 9a4.5 4.5 0 0 1-9 0c0-1.9 1-3 1.8-4 .4 1.2 1 1.8 1.7 2 .3-2.6.2-4.8 1-7Z',
  ready: 'M5.5 15.5a5.5 5.5 0 0 1 11 0ZM4 18h14M11 10V8',
  completed: 'M5 11.5 9.2 15.5 17 7',
  cancelled: 'M6.5 6.5l9 9M15.5 6.5l-9 9',
  back: 'M14 4L7 11L14 18',
  close: 'M5 5l12 12M17 5L5 17',
  receipt: 'M6 3.5h10v15l-2.5-1.5L11 18.5 8.5 17 6 18.5ZM8.5 7.5h5M8.5 11h5',
  edit: 'M4 18l1-4L14.5 4.5l3 3L8 17ZM12.5 6.5l3 3',
  delete: 'M4.5 6.5h13M9 6.5V4h4v2.5M6 6.5l1 12h8l1-12M9.5 10v5M12.5 10v5',
  plus: 'M11 3V19M3 11H19',
  minus: 'M3 11H19',
} as const;

export type IconName = keyof typeof paths;

interface IconProps {
  readonly name: IconName;
  readonly size?: number;
  readonly weight?: number;
}

/** Decoration only. The button or text next to it always says the same in words. */
export function Icon({ name, size = 22, weight = 1.6 }: IconProps): ReactElement {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 22 22" fill="none">
      <path d={paths[name]} stroke="currentColor" strokeWidth={weight} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
