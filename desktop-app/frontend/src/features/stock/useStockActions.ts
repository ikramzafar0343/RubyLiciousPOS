'use client';

import { createUuidV7, formatStockAmount } from '@ruby/business-rules';
import type { StockItem } from '@ruby/desktop-backend/bridge';
import { useApproval } from '@/shared/approval/ApprovalProvider';
import { ask } from '@/shared/counter/bridge';
import { useFeedback } from '@/shared/feedback/ToastProvider';

export interface StockActions {
  /** Each one gives back why it did not work, or null. */
  readonly save: (item: StockItem, before: StockItem | null) => Promise<string | null>;
  readonly remove: (item: StockItem) => Promise<string | null>;
  readonly move: (item: StockItem, changeAmount: number) => Promise<string | null>;
}

export function useStockActions(reload: () => Promise<void>): StockActions {
  const withApproval = useApproval();
  const { say, warn } = useFeedback();

  const write = async (item: StockItem, what: string): Promise<string | null> => {
    const answer = await withApproval(what, (manager) => ask('saveStock', { item, manager }));
    await reload();
    return answer.ok ? null : answer.message;
  };
  const drop = async (item: StockItem): Promise<string | null> => {
    const { stockItemId } = item;
    const answer = await withApproval(`Delete stock item ${item.name}`, (manager) =>
      ask('deleteStock', { stockItemId, manager }),
    );
    await reload();
    return answer.ok ? null : answer.message;
  };
  const shift = async (item: StockItem, changeAmount: number): Promise<string | null> => {
    const move = { movementId: createUuidV7(new Date()), stockItemId: item.stockItemId, changeAmount };
    const answer = await withApproval(`Change the stock of ${item.name}`, (manager) =>
      ask('moveStock', { ...move, manager }),
    );
    await reload();
    return answer.ok ? null : answer.message;
  };
  const undo = async (name: string, run: Promise<string | null>): Promise<void> => {
    const problem = await run;
    if (problem === null) say(`${name} is as it was`);
    else warn(problem);
  };

  return {
    save: async (item, before) => {
      const problem = await write(item, before ? `Change stock item ${before.name}` : `Add stock item ${item.name}`);
      if (problem === null) {
        say(`${item.name} ${before ? 'updated' : 'added to stock'}`, () => {
          void undo(item.name, before ? write(before, `Change stock item ${item.name}`) : drop(item));
        });
      }
      return problem;
    },
    remove: async (item) => {
      const problem = await drop(item);
      if (problem === null) {
        say(`${item.name} deleted from stock`, () => {
          void undo(item.name, write(item, `Add stock item ${item.name}`));
        });
      }
      return problem;
    },
    move: async (item, changeAmount) => {
      const problem = await shift(item, changeAmount);
      if (problem === null) {
        say(`${item.name}, now ${formatStockAmount(item.amount + changeAmount)} ${item.unit}`, () => {
          void undo(item.name, shift(item, -changeAmount));
        });
      }
      return problem;
    },
  };
}
