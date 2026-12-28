import { RuleError } from '../ruleError.ts';

export const orderStages = ['held', 'kitchen', 'ready', 'completed', 'cancelled'] as const;
export type OrderStage = (typeof orderStages)[number];

const allowedMoves: Readonly<Record<OrderStage, readonly OrderStage[]>> = {
  held: ['kitchen', 'cancelled'],
  kitchen: ['ready', 'cancelled'],
  ready: ['completed', 'cancelled'],
  completed: [],
  cancelled: [],
};

export function canMoveStage(from: OrderStage, to: OrderStage): boolean {
  return allowedMoves[from].includes(to);
}

export function moveStage(from: OrderStage, to: OrderStage): OrderStage {
  if (!canMoveStage(from, to)) {
    throw new RuleError('stageMoveNotAllowed', `An order cannot move from ${from} to ${to}`);
  }
  return to;
}
