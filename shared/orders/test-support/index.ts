import { createUuidV7, rupees, toPaisa } from '@ruby/business-rules';
import type { NewOrderRequest } from '../src/newOrderRequest.ts';

export const testNow = new Date('2026-12-28T09:00:00.000Z');

/** Two burgers and one large fries, paid: Rs 1,350. */
export function makeOrder(changes: Partial<NewOrderRequest> = {}): NewOrderRequest {
  const id = (): string => createUuidV7(testNow);
  return {
    orderId: id(),
    orderType: 'takeaway',
    stage: 'kitchen',
    tableName: null,
    customerName: null,
    customerPhone: null,
    deliveryAddress: null,
    lines: [
      {
        lineId: id(),
        menuItemId: id(),
        itemName: 'Test burger',
        sizeName: null,
        unitPricePaisa: rupees(550),
        quantity: 2,
        discountPaisa: toPaisa(0),
        note: 'No onion',
      },
      {
        lineId: id(),
        menuItemId: id(),
        itemName: 'Test fries',
        sizeName: 'Large',
        unitPricePaisa: rupees(250),
        quantity: 1,
        discountPaisa: toPaisa(0),
        note: null,
      },
    ],
    discountPaisa: toPaisa(0),
    chargesPaisa: toPaisa(0),
    taxPaisa: toPaisa(0),
    payment: {
      paymentId: id(),
      method: 'cash',
      amountPaisa: rupees(1_350),
      tenderedPaisa: rupees(1_500),
      reference: null,
    },
    ...changes,
  };
}
