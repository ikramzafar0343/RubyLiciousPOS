import type { OrderStage } from './orderStage.ts';

const places: Readonly<Record<Exclude<OrderStage, 'cancelled'>, number>> = {
  held: 0,
  kitchen: 1,
  ready: 2,
  completed: 3,
};

export interface MergedStage {
  readonly stage: OrderStage;
  /** One device finished the order and another cancelled it. A person must look. */
  readonly isDisputed: boolean;
}

/** Two devices may move one order. The later stage wins, whichever arrives first (docs/rules/07). */
export function mergeStage(present: OrderStage, asked: OrderStage): MergedStage {
  if (present === 'cancelled') return { stage: present, isDisputed: asked === 'completed' };
  if (asked === 'cancelled') {
    return present === 'completed' ? { stage: present, isDisputed: true } : { stage: asked, isDisputed: false };
  }
  return { stage: places[asked] > places[present] ? asked : present, isDisputed: false };
}
