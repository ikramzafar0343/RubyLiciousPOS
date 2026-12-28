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

/** The next step of an open order, and a second step when there is one. */
export function stepsOf(order: OrderView, { actions, onOpen }: OrderButtons): readonly Step[] {
  if (!order.isFromHere) return [];
  const isPaid = order.keptPaisa >= order.totalPaisa;
  const takeCash = { label: 'Take cash', run: () => actions.openInSale(order) };
  switch (order.stage) {
    case 'held':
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
