/** What people do at a counter, for tests that need more than one counter. */
export { deleteProduct, savePicture, saveProduct } from '../src/features/menu/menu.ts';
export { changeOrder } from '../src/features/orders/changeOrder.ts';
export type { OrderChangeRequest } from '../src/features/orders/orderChangeRequest.ts';
export { readReview, settleReview } from '../src/features/review/review.ts';
export { endShift, moveCash, startShift } from '../src/features/shifts/shifts.ts';
export { deleteStock, moveStock, saveStock } from '../src/features/stock/stock.ts';
export { CounterApp } from '../src/app/counterApp.ts';
export { runAction } from '../src/app/runAction.ts';
