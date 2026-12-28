'use client';

import type { MenuItem } from '@ruby/desktop-backend/bridge';
import { ask } from '@/shared/counter/bridge';
import { useFeedback } from '@/shared/feedback/ToastProvider';
import { useMenu } from '@/shared/menu/MenuProvider';

export interface ProductActions {
  /** Both give back why it did not work, or null. */
  readonly save: (item: MenuItem, before: MenuItem | null) => Promise<string | null>;
  readonly remove: (item: MenuItem) => Promise<string | null>;
}

export function useProductActions(): ProductActions {
  const { reload } = useMenu();
  const { say, warn } = useFeedback();

  const write = async (item: MenuItem): Promise<string | null> => {
    const answer = await ask('saveProduct', item);
    await reload();
    return answer.ok ? null : answer.message;
  };
  const drop = async (item: MenuItem): Promise<string | null> => {
    const answer = await ask('deleteProduct', { menuItemId: item.menuItemId });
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
      const problem = await write(item);
      if (problem === null) {
        say(`${item.name} ${before ? 'updated' : 'added to the menu'}`, () => {
          void undo(item.name, before ? write(before) : drop(item));
        });
      }
      return problem;
    },
    remove: async (item) => {
      const problem = await drop(item);
      if (problem === null) say(`${item.name} removed from the menu`, () => void undo(item.name, write(item)));
      return problem;
    },
  };
}
