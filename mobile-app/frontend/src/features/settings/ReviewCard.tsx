'use client';

import { useState, type ReactElement } from 'react';
import { formatRupees } from '@ruby/business-rules';
import { Button } from '@ruby/design';
import type { OrderChangeRequest, OrderView } from '@ruby/mobile-backend/bridge';
import { accepting, businessDay, extraMoney, givingBackExtra, lineText, reviewText, typeAndPlace } from '@ruby/orders';
import { useApproval } from '@/shared/approval/ApprovalProvider';
import { useFeedback } from '@/shared/feedback/ToastProvider';
import { ask } from '@/shared/phone/bridge';
import { useStatus } from '@/shared/phone/PhoneProvider';
import { useRead } from '@/shared/phone/useRead';
import { Card } from '@/shared/ui/Card';
import styles from './ThisPhone.module.css';

/** What two devices did differently while they could not see each other. A manager settles it. */
export function ReviewCard(): ReactElement | null {
  const { sync, today } = useStatus();
  const version = `${sync.needsReview} ${sync.waiting} ${sync.feedPosition}`;
  const { value, reload } = useRead('readReview', null, version);
  const withApproval = useApproval();
  const { say, warn } = useFeedback();
  const [isBusy, setIsBusy] = useState(false);
  if (!value || value.length === 0) return null;

  const send = async (order: OrderView, done: string, change: OrderChangeRequest): Promise<void> => {
    if (isBusy) return;
    setIsBusy(true);
    const answer = await withApproval(`Check order ${order.orderNumber}`, (manager) =>
      ask('changeOrder', { change, manager }),
    );
    if (answer.ok) say(done);
    else warn(answer.message);
    await reload();
    setIsBusy(false);
  };

  return (
    <Card title="Needs review">
      <p>Two devices changed the same order. Nothing is lost. A manager says what is right.</p>
      {value.map((order) => {
        const extra = extraMoney(order);
        return (
          <article key={order.orderId} className={styles['row']}>
            <h3 className={styles['name']}>
              {order.orderNumber}, {formatRupees(order.totalPaisa)}
            </h3>
            <p className={styles['alert']}>Check this order: {reviewText(order.reviewReason ?? '')}.</p>
            <p>
              {typeAndPlace(order)}, {businessDay(order.businessDate, today)}. Money kept:{' '}
              {formatRupees(order.keptPaisa)}
            </p>
            <p>{order.lines.map(lineText).join(', ')}</p>
            <div className={styles['buttons']}>
              {extra > 0 && (
                <Button
                  disabled={isBusy}
                  onClick={() =>
                    void send(
                      order,
                      `${order.orderNumber}: ${formatRupees(extra)} given back`,
                      givingBackExtra(order, 'Taken twice or cancelled'),
                    )
                  }
                >
                  Give back {formatRupees(extra)}
                </Button>
              )}
              <Button
                look="ink"
                disabled={isBusy}
                onClick={() => void send(order, `${order.orderNumber} checked`, accepting(order))}
              >
                It is right
              </Button>
            </div>
          </article>
        );
      })}
    </Card>
  );
}
