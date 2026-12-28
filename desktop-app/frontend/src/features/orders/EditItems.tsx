'use client';

import { useState, type ReactElement } from 'react';
import { formatRupees, sizeNames, type Paisa } from '@ruby/business-rules';
import type { MenuItem } from '@ruby/desktop-backend/bridge';
import { Icon, IconButton, Stepper, TextField } from '@ruby/design';
import { addLine, changeQuantity, newLine, type CartLine } from '@/shared/cart/cart';
import { matches } from '@/shared/menu/menuLists';
import { useMenu } from '@/shared/menu/MenuProvider';
import { lineDetails } from '@/shared/orders/orderText';
import { Dish } from '@/shared/ui/Dish';
import styles from './EditItems.module.css';

interface EditItemsProps {
  readonly lines: readonly CartLine[];
  readonly onChange: (lines: readonly CartLine[]) => void;
}

const mostResults = 6;

interface Choice {
  readonly item: MenuItem;
  readonly sizeIndex: number;
  readonly label: string;
  readonly price: Paisa;
}

/** Every size of a dish is its own choice, so one tap adds it. */
function choicesFor(items: readonly MenuItem[], typed: string): readonly Choice[] {
  if (typed === '') return [];
  return items
    .filter((item) => item.isOnSale && matches(item, typed))
    .flatMap((item) =>
      item.prices.flatMap((price, sizeIndex) => {
        const size = sizeNames[item.sizeSet][sizeIndex] ?? '';
        const isOnlySize = item.prices.filter((other) => other !== null).length === 1;
        return price === null
          ? []
          : [{ item, sizeIndex, price, label: isOnlySize ? item.name : `${item.name}, ${size}` }];
      }),
    )
    .slice(0, mostResults);
}

export function EditItems({ lines, onChange }: EditItemsProps): ReactElement {
  const { items } = useMenu();
  const [typed, setTyped] = useState('');
  const choices = choicesFor(items ?? [], typed.trim());
  return (
    <div>
      <ul className={styles['lines']}>
        {lines.map((line) => (
          <li key={line.lineId} className={styles['line']}>
            <Dish picture={line.picture} name={line.itemName} size={48} />
            <div className={styles['words']}>
              <p className={styles['name']}>{line.itemName}</p>
              <p className={styles['details']}>
                {lineDetails(line)}
                {lineDetails(line) !== '' && <br />}
                {formatRupees(line.unitPricePaisa)} each
              </p>
            </div>
            <Stepper
              value={String(line.quantity)}
              lessLabel={`One ${line.itemName} less`}
              moreLabel={`One ${line.itemName} more`}
              onLess={() => onChange(changeQuantity(lines, line.lineId, -1))}
              onMore={() => onChange(changeQuantity(lines, line.lineId, 1))}
            />
            <IconButton
              isDanger
              label={`Remove ${line.itemName}`}
              onClick={() => onChange(lines.filter((other) => other !== line))}
            >
              <Icon name="delete" size={20} />
            </IconButton>
          </li>
        ))}
      </ul>
      <TextField
        label="Add an item"
        isLabelHidden
        placeholder="Add an item, type its name"
        maxLength={60}
        value={typed}
        onChange={setTyped}
      />
      {choices.map(({ item, sizeIndex, label, price }) => (
        <button
          key={label}
          type="button"
          className={styles['choice']}
          onClick={() => {
            const line = newLine(item, sizeIndex);
            if (line) onChange(addLine(lines, line));
            setTyped('');
          }}
        >
          <Dish picture={item.picture} name={item.name} size={40} />
          <span className={styles['choiceName']}>{label}</span>
          <b>{formatRupees(price)}</b>
        </button>
      ))}
      {typed.trim() !== '' && choices.length === 0 && <p className={styles['none']}>No dish matches.</p>}
    </div>
  );
}
