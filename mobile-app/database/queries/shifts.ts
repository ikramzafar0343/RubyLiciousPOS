import type { DrawerMoney, Paisa } from '@ruby/business-rules';
import type { ShiftRecord } from '../connection/records.ts';
import { withoutFields, type Transaction } from '../connection/transaction.ts';

export const putShift = (tables: Transaction, shift: ShiftRecord): Promise<void> =>
  tables.put('shifts', { ...withoutFields(shift, ['open']), ...(shift.closed === null ? { open: 1 } : {}) });

export const findOpenShift = async (tables: Transaction): Promise<ShiftRecord | undefined> =>
  (await tables.find('shifts', 'open', null))[0];

/** What went through the drawer in one shift. */
export async function readDrawerMoney(tables: Transaction, shift: ShiftRecord): Promise<DrawerMoney> {
  const { shiftId, openingPaisa, movements } = shift;
  const orders = await tables.find('orders', 'shiftIds', shiftId);
  const isHere = (money: { readonly shiftId: string | null }): boolean => money.shiftId === shiftId;
  const payments = orders.flatMap((order) => order.payments).filter((payment) => payment.method === 'cash');
  return {
    openingPaisa,
    takenPaisa: total(payments.filter(isHere)),
    refundedPaisa: total(orders.flatMap((order) => order.refunds).filter(isHere)),
    putInPaisa: total(movements.filter(({ direction }) => direction === 'in')),
    takenOutPaisa: total(movements.filter(({ direction }) => direction === 'out')),
  };
}

const total = (amounts: ReadonlyArray<{ readonly amountPaisa: Paisa }>): Paisa =>
  amounts.reduce((sum, { amountPaisa }) => sum + amountPaisa, 0) as Paisa;
