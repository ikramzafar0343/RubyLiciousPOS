'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { OrderStage } from '@ruby/business-rules';
import type { OrderChangeRequest, OrderView } from '@ruby/desktop-backend/bridge';
import { stageNames } from '@ruby/design';
import { useApproval } from '@/shared/approval/ApprovalProvider';
import { useCartActions, useCartState } from '@/shared/cart/CartProvider';
import { ask } from '@/shared/counter/bridge';
import { useFeedback } from '@/shared/feedback/ToastProvider';
import { cancelling, deleting, undoing, unchanged } from '@/shared/orders/orderChange';

export interface OrderActions {
  /** The order whose button was tapped last, until the PC has answered. */
  readonly busyId: string | null;
  /** Opens the order on the Sale screen, to go on with it or to take the cash. */
  readonly openInSale: (order: OrderView) => void;
  readonly move: (order: OrderView, stage: OrderStage) => void;
  /** These give back why they did not work, or null. */
  readonly save: (order: OrderView, change: OrderChangeRequest, canUndo: boolean) => Promise<string | null>;
  readonly cancel: (order: OrderView, reason: string) => Promise<string | null>;
  readonly remove: (order: OrderView, reason: string) => Promise<string | null>;
}

export function useOrderActions(reload: () => Promise<void>): OrderActions {
  const [busyId, setBusyId] = useState<string | null>(null);
  const router = useRouter();
  const withApproval = useApproval();
  const { say, warn } = useFeedback();
  const { cart } = useCartState();
  const { open, clear } = useCartActions();

  const send = async (what: string, change: OrderChangeRequest): Promise<string | null> => {
    const answer = await withApproval(what, (manager) => ask('changeOrder', { change, manager }));
    // The order that is open on the Sale screen is now an old version.
    if (answer.ok && cart?.opened && cart.orderId === change.orderId) clear();
    await reload();
    return answer.ok ? null : answer.message;
  };

  const undo = async (before: OrderView): Promise<void> => {
    const now = await ask('readOrder', { orderId: before.orderId });
    const problem = now.ok ? await send(`Change ${before.orderNumber} back`, undoing(before, now.value)) : now.message;
    if (problem === null) say(`${before.orderNumber} is as it was`);
    else warn(problem);
  };

  const once = async (order: OrderView, run: () => Promise<void>): Promise<void> => {
    if (busyId !== null) return;
    setBusyId(order.orderId);
    await run();
    setBusyId(null);
  };

  return {
    busyId,
    openInSale: (order) =>
      void once(order, async () => {
        if (await open(order)) router.push('/sale/');
      }),
    move: (order, stage) =>
      void once(order, async () => {
        const problem = await send(`Move ${order.orderNumber}`, { ...unchanged(order), stage });
        if (problem === null) say(`${order.orderNumber}: ${stageNames[stage]}`);
        else warn(problem);
      }),
    save: async (order, change, canUndo) => {
      const problem = await send(`Change paid order ${order.orderNumber}`, change);
      if (problem === null) say(`${order.orderNumber} updated`, canUndo ? () => void undo(order) : undefined);
      return problem;
    },
    cancel: async (order, reason) => {
      const problem = await send(`Cancel order ${order.orderNumber}`, cancelling(order, reason));
      if (problem === null) say(`${order.orderNumber} cancelled`);
      return problem;
    },
    remove: async (order, reason) => {
      const problem = await send(`Delete order ${order.orderNumber}`, deleting(order, reason));
      if (problem === null) say(`${order.orderNumber} deleted`);
      return problem;
    },
  };
}
