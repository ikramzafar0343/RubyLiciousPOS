import type { ReactElement } from 'react';
import { formatStockAmount, stockLevel, stockUnit } from '@ruby/business-rules';
import type { StockItem } from '@ruby/mobile-backend/bridge';
import { classNames, Icon, IconButton, Stepper, StockBadge } from '@ruby/design';
import styles from './StockRow.module.css';

interface StockRowProps {
  readonly item: StockItem;
  readonly isBusy: boolean;
  readonly onMove: (changeAmount: number) => void;
  readonly onEdit: () => void;
}

/** Things that are used by the dozen move in tens. */
const largeStepFrom = 24 * stockUnit;

export function StockRow({ item, isBusy, onMove, onEdit }: StockRowProps): ReactElement {
  const { name, unit, amount, reorderBelow } = item;
  const level = stockLevel(amount, reorderBelow);
  const step = (reorderBelow >= largeStepFrom ? 10 : 1) * stockUnit;
  // A full bar is four times the amount at which to buy more.
  const share = Math.min(1, Math.max(0, amount) / Math.max(stockUnit, reorderBelow) / 4);
  return (
    <li className={styles['row']}>
      <div className={styles['line']}>
        <div className={styles['words']}>
          <h2 className={styles['name']}>{name}</h2>
          <p className={styles['reorder']}>
            Reorder below {formatStockAmount(reorderBelow)} {unit}
          </p>
          {amount < 0 && <p className={styles['warning']}>Below zero. Count it and correct the amount</p>}
        </div>
        <StockBadge level={level} />
        <IconButton label={`Edit ${name}`} onClick={onEdit}>
          <Icon name="edit" size={20} />
        </IconButton>
      </div>
      <div aria-hidden="true" className={styles['bar']}>
        <div className={classNames(styles['fill'], styles[level])} style={{ transform: `scaleX(${share})` }} />
      </div>
      <div className={styles['line']}>
        <p className={styles['amount']}>
          <span className={styles['number']}>{formatStockAmount(amount)}</span> {unit}
        </p>
        <Stepper
          value={formatStockAmount(step)}
          lessLabel={`Take ${formatStockAmount(step)} ${unit} of ${name} out`}
          moreLabel={`Add ${formatStockAmount(step)} ${unit} of ${name}`}
          isOff={isBusy}
          onLess={() => {
            if (amount > 0) onMove(-Math.min(step, amount));
          }}
          onMore={() => onMove(step)}
        />
      </div>
    </li>
  );
}
