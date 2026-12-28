'use client';

import { useState, type ReactElement } from 'react';
import { sizeNames, type Paisa } from '@ruby/business-rules';
import type { MenuItem } from '@ruby/mobile-backend/bridge';
import { classNames, Icon, IconButton, Switch } from '@ruby/design';
import { fieldText, readRupees, rupeesText } from '@ruby/orders';
import { Dish } from '@/shared/ui/Dish';
import styles from './ProductRow.module.css';

interface ProductRowProps {
  readonly item: MenuItem;
  readonly onSave: (item: MenuItem, before: MenuItem) => void;
  readonly onEdit: () => void;
}

/** One dish with its prices, which can be changed right here. Everything else is behind the pen. */
export function ProductRow({ item, onSave, onEdit }: ProductRowProps): ReactElement {
  const { name, category, heading, isOnSale, prices } = item;
  return (
    <li className={styles['row']}>
      <div className={styles['top']}>
        <Dish picture={item.picture} name={name} size={60} />
        <div className={styles['words']}>
          <h2 className={styles['name']}>{name}</h2>
          <p className={styles['category']}>{heading === category ? category : `${category}, ${heading}`}</p>
          {prices.every((price) => price === null) && <p className={styles['need']}>Set a price</p>}
        </div>
        <IconButton label={`Edit ${name}`} onClick={onEdit}>
          <Icon name="edit" size={20} />
        </IconButton>
      </div>
      <div className={styles['prices']}>
        {sizeNames[item.sizeSet].map((size, index) => (
          <PriceField
            // A new saved price starts the field again.
            key={`${index} ${String(prices[index] ?? null)}`}
            label={size ?? 'Price'}
            spokenLabel={`Price of ${name}${size === null ? '' : `, ${size}`}`}
            price={prices[index] ?? null}
            onSave={(price) => {
              onSave({ ...item, prices: prices.map((old, position) => (position === index ? price : old)) }, item);
            }}
          />
        ))}
        <span className={styles['sale']}>
          <Switch
            isOn={isOnSale}
            label={`${name} is on sale`}
            onFlip={() => onSave({ ...item, isOnSale: !isOnSale }, item)}
          >
            {isOnSale ? 'On sale' : 'Sold out'}
          </Switch>
        </span>
      </div>
    </li>
  );
}

interface PriceFieldProps {
  readonly label: string;
  readonly spokenLabel: string;
  readonly price: Paisa | null;
  readonly onSave: (price: Paisa | null) => void;
}

/** The price is saved when the person leaves the field or presses Enter, not after each number. */
function PriceField({ label, spokenLabel, price, onSave }: PriceFieldProps): ReactElement {
  const saved = fieldText(price);
  const [typed, setTyped] = useState(saved);
  const isMissing = readRupees(typed) === null;
  return (
    <label className={styles['priceLabel']}>
      {label}
      <input
        aria-label={spokenLabel}
        inputMode="numeric"
        enterKeyHint="done"
        autoComplete="off"
        placeholder="0"
        value={typed}
        onChange={(event) => setTyped(rupeesText(event.target.value))}
        onBlur={() => {
          if (typed !== saved) onSave(readRupees(typed));
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur();
          if (event.key === 'Escape') setTyped(saved);
        }}
        className={classNames(styles['price'], isMissing && styles['missing'])}
      />
    </label>
  );
}
