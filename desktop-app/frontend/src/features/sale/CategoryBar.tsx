import type { ReactElement } from 'react';
import type { MenuItem } from '@ruby/desktop-backend/bridge';
import { classNames } from '@ruby/design';
import { categoriesOf } from '@/shared/menu/menuLists';
import { categoryPicture } from '@/shared/menu/pictures';
import { Dish } from '@/shared/ui/Dish';
import styles from './CategoryBar.module.css';

interface CategoryBarProps {
  readonly items: readonly MenuItem[];
  readonly chosen: string | null;
  readonly onChoose: (category: string) => void;
}

export function CategoryBar({ items, chosen, onChoose }: CategoryBarProps): ReactElement {
  const firstPicture = (category: string): string =>
    items.find((item) => item.category === category)?.picture ?? 'zinger';
  return (
    <div role="group" aria-label="Categories" className={styles['bar']}>
      {['All', ...categoriesOf(items)].map((category) => (
        <button
          key={category}
          type="button"
          aria-pressed={category === chosen}
          onClick={() => onChoose(category)}
          className={classNames(styles['category'], category === chosen && styles['chosen'])}
        >
          <span className={styles['circle']}>
            <Dish picture={categoryPicture(category, firstPicture(category))} name={category} size={40} />
          </span>
          <span className={styles['name']}>{category}</span>
        </button>
      ))}
    </div>
  );
}
