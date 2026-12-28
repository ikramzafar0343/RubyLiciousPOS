'use client';

import { useState, type ReactElement } from 'react';
import { createUuidV7, formatStockAmount, readStockAmount, RuleError } from '@ruby/business-rules';
import type { StockItem } from '@ruby/desktop-backend/bridge';
import { Button, Drawer, TextField } from '@ruby/design';
import styles from './StockPanel.module.css';
import type { StockActions } from './useStockActions';

interface StockPanelProps {
  /** Null for a new item. */
  readonly item: StockItem | null;
  readonly actions: StockActions;
  readonly onClose: () => void;
}

const amountText = (amount: number): string => formatStockAmount(amount).replaceAll(',', '');

export function StockPanel({ item, actions, onClose }: StockPanelProps): ReactElement {
  const [stockItemId] = useState(() => item?.stockItemId ?? createUuidV7(new Date()));
  const [name, setName] = useState(item?.name ?? '');
  const [unit, setUnit] = useState(item?.unit ?? '');
  const [amount, setAmount] = useState(item ? amountText(item.amount) : '');
  const [reorder, setReorder] = useState(item ? amountText(item.reorderBelow) : '');
  const [problem, setProblem] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const amountNow = read(amount);
  const reorderBelow = read(reorder);

  const run = async (send: () => Promise<string | null>): Promise<void> => {
    if (isBusy) return;
    setIsBusy(true);
    const answer = await send();
    setIsBusy(false);
    if (answer === null) onClose();
    else setProblem(answer);
  };
  const save = (): void => {
    if (amountNow === null || reorderBelow === null || name.trim() === '') return;
    const form = { stockItemId, name: name.trim(), unit: unit.trim() || 'pcs', reorderBelow, amount: amountNow };
    void run(() => actions.save(form, item));
  };

  return (
    <Drawer
      title={item ? 'Edit stock item' : 'Add stock item'}
      onClose={onClose}
      footer={
        <>
          <p role="status" className={styles['problem']}>
            {problem}
          </p>
          <div className={styles['buttons']}>
            {item && (
              <Button
                look="dangerOutline"
                size="large"
                disabled={isBusy}
                onClick={() => void run(() => actions.remove(item))}
              >
                Delete
              </Button>
            )}
            <Button
              look="ink"
              size="large"
              isWide
              disabled={isBusy || name.trim() === '' || amountNow === null || reorderBelow === null}
              onClick={save}
            >
              Save item
            </Button>
          </div>
        </>
      }
    >
      <TextField label="Name" placeholder="Mozzarella cheese" maxLength={40} value={name} onChange={setName} />
      <TextField label="Counted in" placeholder="kg" maxLength={12} value={unit} onChange={setUnit} />
      <TextField
        label="Amount now"
        placeholder="0"
        inputMode="decimal"
        value={amount}
        onChange={setAmount}
        problem={amountNow === null ? numberHelp : null}
      />
      <TextField
        label="Warn me below"
        placeholder="0"
        inputMode="decimal"
        value={reorder}
        onChange={setReorder}
        problem={reorderBelow === null ? numberHelp : null}
      />
    </Drawer>
  );
}

const numberHelp = 'Enter a number such as 12 or 1.5';

/** Null when it is not an amount. */
function read(typed: string): number | null {
  try {
    return readStockAmount(typed);
  } catch (error) {
    if (error instanceof RuleError) return null;
    throw error;
  }
}
