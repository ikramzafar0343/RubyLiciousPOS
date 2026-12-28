import { memo, type ReactElement } from 'react';
import { formatRupees, sizeNames } from '@ruby/business-rules';
import type { MenuItem } from '@ruby/desktop-backend/bridge';
import { classNames, Icon } from '@ruby/design';
import { Dish } from '@/shared/ui/Dish';
import styles from './DishCard.module.css';

interface DishCardProps {
  readonly item: MenuItem;
  readonly inCart: number;
  readonly isOpen: boolean;
  /** `sizeIndex` is null when the size must be chosen first. */
  readonly onChoose: (item: MenuItem, sizeIndex: number | null) => void;
  readonly onClose: () => void;
}

/** The whole card can be tapped. More than one size opens the choice on the card itself. */
export const DishCard = memo(function DishCard(props: DishCardProps): ReactElement {
  const { item, inCart, isOpen, onChoose, onClose } = props;
  const sizes = item.prices.flatMap((price, index) =>
    price === null ? [] : [{ index, price, name: sizeNames[item.sizeSet][index] ?? '' }],
  );
  const [first] = sizes;
  const last = sizes.at(-1);
  const isOff = !item.isOnSale || !first;
  const priceText = !item.isOnSale ? 'Sold out' : first ? formatRupees(first.price) : 'Price not set';
  const more = isOff || !last || sizes.length < 2 ? '' : moreText(sizes.length, last.name, last.price);

  return (
    <article className={classNames(styles['card'], inCart > 0 && styles['inCart'], isOff && styles['off'])}>
      <span className={styles['picture']}>
        <Dish picture={item.picture} name={item.name} size={164} />
      </span>
      <div className={styles['words']}>
        <h3 className={styles['name']}>{item.name}</h3>
        <div className={styles['row']}>
          <p className={styles['prices']}>
            <span className={styles['price']}>{priceText}</span>
            <span className={styles['more']}>{more}</span>
          </p>
          <span aria-hidden="true" className={styles['add']}>
            {inCart > 0 ? inCart : <Icon name="plus" size={18} weight={2.4} />}
          </span>
        </div>
      </div>
      <button
        type="button"
        disabled={isOff}
        aria-label={`Add ${item.name}, ${priceText}${inCart > 0 ? `, ${inCart} in the order` : ''}`}
        className={styles['cover']}
        onClick={() => onChoose(item, sizes.length === 1 && first ? first.index : null)}
      />
      {isOpen && (
        <div
          role="group"
          aria-label={`Size of ${item.name}`}
          className={styles['sizes']}
          onKeyDown={(event) => {
            if (event.key === 'Escape') onClose();
          }}
        >
          <div className={styles['sizesTop']}>
            <h3 className={styles['sizesName']}>{item.name}</h3>
            <button type="button" aria-label="Close sizes" onClick={onClose} className={styles['close']}>
              <Icon name="close" size={16} />
            </button>
          </div>
          <div className={styles['choices']}>
            {sizes.map(({ index, name, price }) => (
              <button
                key={index}
                type="button"
                autoFocus={index === first?.index}
                onClick={() => onChoose(item, index)}
                className={styles['choice']}
              >
                <span className={styles['choiceName']}>{name}</span>
                <span className={styles['choicePrice']}>{withoutRs(price)}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </article>
  );
});

const withoutRs = (price: Parameters<typeof formatRupees>[0]): string => formatRupees(price).replace('Rs ', '');
const moreText = (count: number, name: string, price: Parameters<typeof formatRupees>[0]): string =>
  count === 2 ? `${name} ${withoutRs(price)}` : `up to ${withoutRs(price)}`;
