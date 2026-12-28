'use client';

import { useState, type ReactElement } from 'react';
import { createUuidV7, sizeNames, sizeSets, type SizeSet } from '@ruby/business-rules';
import type { MenuItem } from '@ruby/desktop-backend/bridge';
import { Button, Chip, Drawer, FieldGroup, Switch, TextField } from '@ruby/design';
import { fieldText, readRupees, rupeesText } from '@/shared/format/money';
import { categoriesOf } from '@/shared/menu/menuLists';
import { useMenu } from '@/shared/menu/MenuProvider';
import { menuCategories } from '@/shared/menu/pictures';
import { PictureChoice, PicturePreview } from './PictureFields';
import styles from './ProductPanel.module.css';
import type { ProductActions } from './useProductActions';

const sizeSetNames: Readonly<Record<SizeSet, string>> = {
  one: 'One price',
  mediumLarge: 'Medium and large',
  singleMeal: 'Single and meal',
  people: '2 to 6 people',
};

interface ProductPanelProps {
  /** Null for a new product. */
  readonly item: MenuItem | null;
  readonly category: string;
  readonly actions: ProductActions;
  readonly onClose: () => void;
}

interface Form extends Omit<MenuItem, 'prices'> {
  /** What is typed for each size. */
  readonly prices: readonly string[];
}

const formOf = (item: MenuItem | null, category: string): Form =>
  item
    ? { ...item, prices: item.prices.map(fieldText) }
    : {
        menuItemId: createUuidV7(new Date()),
        category,
        heading: '',
        name: '',
        picture: 'zinger',
        sizeSet: 'one',
        sauces: [],
        isOnSale: true,
        prices: [''],
      };

export function ProductPanel({ item, category, actions, onClose }: ProductPanelProps): ReactElement {
  const { items } = useMenu();
  const [form, setForm] = useState(() => formOf(item, category));
  const [problem, setProblem] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const set = (part: Partial<Form>): void => {
    setProblem(null);
    setForm((now) => ({ ...now, ...part }));
  };
  const name = form.name.trim();
  const missing = missingIn(form, items ?? []);

  const run = async (send: () => Promise<string | null>): Promise<void> => {
    if (isBusy) return;
    setIsBusy(true);
    const answer = await send();
    setIsBusy(false);
    if (answer === null) onClose();
    else setProblem(answer);
  };
  const save = (): Promise<string | null> => {
    const heading = form.heading.trim() || form.category;
    return actions.save({ ...form, name, heading, prices: form.prices.map(readRupees) }, item);
  };

  return (
    <Drawer
      title={item ? 'Edit product' : 'Add product'}
      onClose={onClose}
      footer={
        <>
          <p role="status" className={styles['problem']}>
            {problem ?? missing}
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
            <Button look="ink" size="large" isWide disabled={missing !== null || isBusy} onClick={() => void run(save)}>
              Save product
            </Button>
          </div>
        </>
      }
    >
      <PicturePreview
        picture={form.picture}
        name={name === '' ? 'New product' : name}
        onChoose={(picture) => set({ picture })}
      />
      <TextField
        label="Name"
        placeholder="Zinger Supreme Burger"
        maxLength={60}
        value={form.name}
        onChange={(typed) => set({ name: typed })}
      />
      <FieldGroup label="Category">
        {[...new Set([...menuCategories, ...categoriesOf(items ?? [])])].map((option) => (
          <Chip key={option} isOn={option === form.category} onChoose={() => set({ category: option })}>
            {option}
          </Chip>
        ))}
      </FieldGroup>
      <TextField
        label="Heading on the menu"
        placeholder="Same as category"
        maxLength={40}
        value={form.heading}
        onChange={(heading) => set({ heading })}
      />
      <div>
        <FieldGroup label="Sizes and prices">
          {sizeSets.map((sizeSet) => (
            <Chip
              key={sizeSet}
              isOn={sizeSet === form.sizeSet}
              onChoose={() => set({ sizeSet, prices: sizeNames[sizeSet].map((_, index) => form.prices[index] ?? '') })}
            >
              {sizeSetNames[sizeSet]}
            </Chip>
          ))}
        </FieldGroup>
        <div className={styles['prices']}>
          {sizeNames[form.sizeSet].map((size, index) => (
            <TextField
              key={size}
              label={size ?? 'Price'}
              look="amount"
              inputMode="numeric"
              placeholder="0"
              value={form.prices[index] ?? ''}
              onChange={(typed) =>
                set({ prices: form.prices.map((old, position) => (position === index ? rupeesText(typed) : old)) })
              }
            />
          ))}
        </div>
      </div>
      <PictureChoice picture={form.picture} onChoose={(picture) => set({ picture })} />
      <Switch isOn={form.isOnSale} label="On sale" onFlip={() => set({ isOnSale: !form.isOnSale })}>
        {form.isOnSale ? 'On sale' : 'Sold out'}
      </Switch>
    </Drawer>
  );
}

function missingIn(form: Form, items: readonly MenuItem[]): string | null {
  const name = form.name.trim().toLowerCase();
  if (name === '') return 'Give the product a name.';
  if (items.some((other) => other.menuItemId !== form.menuItemId && other.name.toLowerCase() === name)) {
    return 'Another product already has this name.';
  }
  return form.prices.some((typed) => Number(typed) > 0) ? null : 'Enter at least one price.';
}
