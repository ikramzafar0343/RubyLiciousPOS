import { toPaisa, type OrderStage, type Paisa } from '@ruby/business-rules';
import { ask } from '@/shared/counter/bridge';
import { type Cart, cartTotals, cashPayment, toNewOrder, toOrderChange } from '@ruby/orders';
import type { FinishedSale } from './CartProvider';

type SaveResult =
  | { readonly ok: true; readonly notice: string; readonly finished: FinishedSale | null }
  | { readonly ok: false; readonly message: string };

/** Saves a new order, or the change of an order that was opened from the Orders screen. */
export async function saveCartAsOrder(
  cart: Cart,
  wanted: 'held' | 'kitchen',
  tenderedPaisa: Paisa | null,
): Promise<SaveResult> {
  const totalPaisa = cartTotals(cart)?.totalPaisa;
  if (totalPaisa === undefined) return { ok: false, message: 'Choose a dish first' };
  if (cart.orderType === 'delivery' && cart.place.trim() === '') {
    return { ok: false, message: 'Write the delivery address first' };
  }
  const payment = tenderedPaisa === null ? null : cashPayment(cart, tenderedPaisa);
  const stage = stageAfter(cart, wanted, payment !== null);
  const { opened } = cart;
  const answer = opened
    ? await ask('changeOrder', { change: toOrderChange(cart, opened.version, stage, payment), manager: null })
    : await ask('saveOrder', toNewOrder(cart, wanted, payment));
  // An opened order that is put back without a change needs no saving.
  if (!answer.ok && !(opened && answer.code === 'nothingChanged')) return { ok: false, message: answer.message };

  const orderNumber = answer.ok ? answer.value.orderNumber : (opened?.orderNumber ?? '');
  const notice = `${orderNumber} ${stage === 'held' ? 'is on hold' : 'was sent to the kitchen, unpaid'}`;
  if (!payment || tenderedPaisa === null) return { ok: true, notice, finished: null };
  const finished = {
    orderId: cart.orderId,
    orderNumber,
    orderType: cart.orderType,
    stage,
    lines: cart.lines,
    totalPaisa,
    tenderedPaisa,
    changePaisa: toPaisa(tenderedPaisa - payment.amountPaisa),
    isNew: opened === null,
  };
  return { ok: true, notice, finished };
}

/** An order that is ready and gets paid is handed over at the same moment. */
function stageAfter({ opened }: Cart, wanted: 'held' | 'kitchen', isPaid: boolean): OrderStage {
  if (!opened || opened.stage === 'held') return wanted;
  return isPaid && opened.stage === 'ready' ? 'completed' : opened.stage;
}
