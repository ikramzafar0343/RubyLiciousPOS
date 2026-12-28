import type { ReactElement } from 'react';
import type { OrderStage } from '@ruby/business-rules';
import { classNames } from './classNames.ts';
import { Icon } from './Icon.tsx';
import styles from './Badges.module.css';

export const stageNames: Readonly<Record<OrderStage, string>> = {
  held: 'On hold',
  kitchen: 'In kitchen',
  ready: 'Ready',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

/** The stage is always a word, an icon and a colour together, so nobody depends on colour alone (UI-22). */
export function StageBadge({ stage }: { readonly stage: OrderStage }): ReactElement {
  return (
    <span className={classNames(styles['stage'], styles[stage])}>
      <Icon name={stage} size={16} weight={2.2} />
      {stageNames[stage]}
    </span>
  );
}

export type PaymentLook = 'paid' | 'unpaid' | 'partlyPaid' | 'refunded' | 'notCharged';
const paymentNames: Readonly<Record<PaymentLook, string>> = {
  paid: 'Paid',
  unpaid: 'Unpaid',
  partlyPaid: 'Partly paid',
  refunded: 'Refunded',
  notCharged: 'Not charged',
};

/** Payment has its own shape, so it is never taken for a stage. */
export function PaymentBadge(props: { readonly payment: PaymentLook; readonly isOnDark?: boolean }): ReactElement {
  const { payment, isOnDark = false } = props;
  return (
    <span className={classNames(styles['payment'], styles[payment], isOnDark && styles['onDark'])}>
      {paymentNames[payment]}
    </span>
  );
}
