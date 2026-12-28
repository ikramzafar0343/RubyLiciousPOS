import type { OrderView } from '@ruby/desktop-backend/bridge';
import type { OrderActions } from './useOrderActions';

export interface OrderPanelRequest {
  readonly kind: 'papers' | 'edit' | 'cancel' | 'delete';
  readonly order: OrderView;
}

export interface OrderButtons {
  readonly actions: OrderActions;
  readonly onOpen: (request: OrderPanelRequest) => void;
}

interface Step {
  readonly label: string;
  readonly run: () => void;
}

/** Without internet only the counter that made an order may edit it. Another one can still move it and take cash. */
export const canEdit = (order: OrderView, isOnline: boolean): boolean => order.isFromHere || isOnline;

/** The next step of an open order, and a second step when there is one. */
export function stepsOf(order: OrderView, isOnline: boolean, { actions, onOpen }: OrderButtons): readonly Step[] {
  const isPaid = order.keptPaisa >= order.totalPaisa;
  const takeCash = { label: 'Take cash', run: () => actions.openInSale(order) };
  switch (order.stage) {
    case 'held':
      if (!canEdit(order, isOnline)) return [];
      return [
        { label: 'Resume', run: () => actions.openInSale(order) },
        { label: 'Cancel order', run: () => onOpen({ kind: 'cancel', order }) },
      ];
    case 'kitchen': {
      const ready = { label: 'Mark ready', run: () => actions.move(order, 'ready') };
      return isPaid ? [ready] : [ready, takeCash];
    }
    case 'ready':
      return isPaid ? [{ label: 'Hand over', run: () => actions.move(order, 'completed') }] : [takeCash];
    case 'completed':
      return isPaid ? [] : [takeCash];
    case 'cancelled':
      return [];
  }
}
