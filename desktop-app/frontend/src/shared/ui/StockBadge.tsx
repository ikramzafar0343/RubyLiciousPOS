import type { ReactElement } from 'react';
import type { StockLevel } from '@ruby/business-rules';
import { classNames } from '@ruby/design';
import styles from './StockBadge.module.css';

const names: Readonly<Record<StockLevel, string>> = { out: 'Out', low: 'Low', enough: 'Enough' };

export const StockBadge = ({ level }: { readonly level: StockLevel }): ReactElement => (
  <span className={classNames(styles['badge'], styles[level])}>{names[level]}</span>
);
