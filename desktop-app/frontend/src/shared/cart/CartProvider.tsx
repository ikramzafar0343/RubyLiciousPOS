'use client';

import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactElement, ReactNode } from 'react';
import type { OrderStage, Paisa } from '@ruby/business-rules';
import type { OrderType } from '@ruby/contracts';
import type { MenuItem, OrderView } from '@ruby/desktop-backend/bridge';
import { ask } from '@/shared/counter/bridge';
import { useFeedback, type Feedback } from '@/shared/feedback/ToastProvider';
import { useMenu } from '@/shared/menu/MenuProvider';
import { addLine, areLinesLocked, type Cart, type CartLine, isCart, newCart, newLine, openOrder } from '@ruby/orders';
import { saveCartAsOrder } from './saveCartAsOrder';

/** A sale that was just paid. It is shown until the next order starts. */
export interface FinishedSale {
  readonly orderId: string;
  readonly orderNumber: string;
  readonly orderType: OrderType;
  readonly stage: OrderStage;
  readonly lines: readonly CartLine[];
  readonly totalPaisa: Paisa;
  readonly tenderedPaisa: Paisa;
  readonly changePaisa: Paisa;
  /** A new order goes to the cloud. A later payment of an old order stays on this PC for now. */
  readonly isNew: boolean;
}

interface CartState {
  /** Null until the cart that was kept on the PC is read. */
  readonly cart: Cart | null;
  readonly finished: FinishedSale | null;
  readonly notice: string | null;
}

interface CartActions {
  readonly change: (update: (cart: Cart) => Cart) => void;
  readonly add: (item: MenuItem, sizeIndex: number) => void;
  readonly clear: () => void;
  readonly dismiss: () => void;
  /** Saves the cart. With `tenderedPaisa` the customer pays now. Returns why it did not work, or null. */
  readonly save: (stage: 'held' | 'kitchen', tenderedPaisa: Paisa | null) => Promise<string | null>;
  /** Opens a saved order. An unfinished cart is put on hold first. Returns false when that did not work. */
  readonly open: (order: OrderView) => Promise<boolean>;
}

const StateContext = createContext<CartState>({ cart: null, finished: null, notice: null });
const ActionsContext = createContext<CartActions | null>(null);

export function CartProvider({ children }: { readonly children: ReactNode }): ReactElement {
  const [state, setState] = useState<CartState>({ cart: null, finished: null, notice: null });
  const latest = useRef<CartState>(state);
  const isSaving = useRef(false);
  const feedback = useFeedback();
  const { find } = useMenu();
  const outside = useRef<{ feedback: Feedback; find: typeof find }>({ feedback, find });
  useEffect(() => {
    outside.current = { feedback, find };
  });

  const actions = useMemo<CartActions>(() => {
    const show = (next: CartState): void => {
      latest.current = next;
      setState(next);
      // Every change is kept on the PC at once, so a power cut does not lose the order (ELE-19).
      void ask('saveCart', { cart: next.cart }).then((answer) => {
        if (!answer.ok && answer.code !== 'notSignedIn') outside.current.feedback.warn(answer.message);
      });
    };
    const save: CartActions['save'] = async (stage, tenderedPaisa) => {
      const { cart } = latest.current;
      if (!cart || isSaving.current) return null;
      isSaving.current = true;
      const result = await saveCartAsOrder(cart, stage, tenderedPaisa);
      isSaving.current = false;
      if (!result.ok) return result.message;
      show({ cart: newCart(), finished: result.finished, notice: result.finished ? null : result.notice });
      return null;
    };
    return {
      change: (update) => {
        const { cart } = latest.current;
        if (cart && !isSaving.current) show({ ...latest.current, cart: update(cart) });
      },
      add: (item, sizeIndex) => {
        const { cart, finished } = latest.current;
        const line = newLine(item, sizeIndex);
        if (!cart || !line || isSaving.current) return;
        const target = finished || areLinesLocked(cart) ? newCart() : cart;
        const lines = addLine(target.lines, line);
        if (lines === target.lines) outside.current.feedback.warn('This order is full. Start another order.');
        else show({ cart: { ...target, lines }, finished: null, notice: null });
      },
      clear: () => show({ cart: newCart(), finished: null, notice: null }),
      dismiss: () => show({ ...latest.current, finished: null, notice: null }),
      save,
      open: async (order) => {
        const { cart } = latest.current;
        if (!cart) return false;
        let notice: string | null = null;
        const mustPark = cart.lines.length > 0 && !areLinesLocked(cart) && cart.orderId !== order.orderId;
        if (mustPark) {
          const problem = await save('held', null);
          if (problem !== null) {
            outside.current.feedback.warn(`The order on the Sale screen could not be put on hold. ${problem}`);
            return false;
          }
          ({ notice } = latest.current);
        }
        show({ cart: openOrder(order, outside.current.find), finished: null, notice });
        return true;
      },
    };
  }, []);

  useEffect(() => {
    let isGone = false;
    void readKeptCart().then((cart) => {
      if (isGone || latest.current.cart) return;
      latest.current = { cart, finished: null, notice: null };
      setState(latest.current);
    });
    return () => {
      isGone = true;
    };
  }, []);

  return (
    <ActionsContext value={actions}>
      <StateContext value={state}>{children}</StateContext>
    </ActionsContext>
  );
}

/** The cart from before a restart or a lock, unless it was saved as an order just before that. */
async function readKeptCart(): Promise<Cart> {
  const kept = await ask('readCart', null);
  if (!kept.ok || !isCart(kept.value)) return newCart();
  const cart = kept.value;
  if (cart.opened) {
    const order = await ask('readOrder', { orderId: cart.orderId });
    return order.ok && order.value.version === cart.opened.version ? cart : newCart();
  }
  const saved = await ask('isOrderSaved', { orderId: cart.orderId });
  return saved.ok && !saved.value ? cart : newCart();
}

export const useCartState = (): CartState => useContext(StateContext);

export function useCartActions(): CartActions {
  const actions = useContext(ActionsContext);
  if (!actions) throw new Error('The cart is not available here');
  return actions;
}
