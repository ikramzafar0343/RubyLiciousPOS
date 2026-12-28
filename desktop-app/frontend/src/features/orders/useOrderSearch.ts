'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { OrderPlace, OrderView } from '@ruby/desktop-backend/bridge';
import { ask } from '@/shared/counter/bridge';
import type { PaymentFilter } from './OrderColumns';

export interface OrderSearch {
  /** Null until the first answer. */
  readonly orders: readonly OrderView[] | null;
  readonly problem: string | null;
  readonly hasMore: boolean;
  readonly loadMore: () => Promise<void>;
  readonly reload: () => Promise<void>;
}

const pageSize = 20;
const typingPauseMs = 150;

/** Reads the orders of all days page by page. After a change it reads the first page again. */
export function useOrderSearch(text: string, payment: PaymentFilter, isOn: boolean): OrderSearch {
  const [orders, setOrders] = useState<readonly OrderView[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const question = useRef(0);

  const read = useCallback(
    async (known: readonly OrderView[]) => {
      question.current += 1;
      const mine = question.current;
      const answer = await ask('searchOrders', { text, payment, after: placeOf(known.at(-1)) });
      if (question.current !== mine) return;
      setProblem(answer.ok ? null : answer.message);
      if (!answer.ok) return;
      setOrders([...known, ...answer.value]);
      setHasMore(answer.value.length === pageSize);
    },
    [text, payment],
  );

  useEffect(() => {
    if (!isOn) return;
    const timer = setTimeout(() => void read([]), typingPauseMs);
    return () => clearTimeout(timer);
  }, [read, isOn]);

  return { orders, problem, hasMore, loadMore: () => read(orders ?? []), reload: () => read([]) };
}

const placeOf = (order: OrderView | undefined): OrderPlace | null =>
  order ? { businessDate: order.businessDate, createdAt: order.createdAt, orderId: order.orderId } : null;
