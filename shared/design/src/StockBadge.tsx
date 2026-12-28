import type { ReactElement } from 'react';
import type { StockLevel } from '@ruby/business-rules';
import { classNames } from './classNames.ts';
import styles from './StockBadge.module.css';

/** How much is left, in a word and a colour. */
const names: Readonly<Record<StockLevel, string>> = { out: 'Out', low: 'Low', enough: 'Enough' };

export const StockBadge = ({ level }: { readonly level: StockLevel }): ReactElement => (
  <span className={classNames(styles['badge'], styles[level])}>{names[level]}</span>
);
