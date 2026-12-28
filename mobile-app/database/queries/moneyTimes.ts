import type { OrderRecord } from '../connection/records.ts';

/** When money of this order was taken or given back. The index of the dashboard reads it. */
export const moneyTimesOf = ({ payments, refunds }: Pick<OrderRecord, 'payments' | 'refunds'>): string[] => [
  ...new Set([...payments.map(({ takenAt }) => takenAt), ...refunds.map(({ givenAt }) => givenAt)]),
];
