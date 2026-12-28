import type { ReactElement } from 'react';
import { classNames } from '@ruby/design';
import styles from './Loading.module.css';

const rows = [0, 1, 2, 3, 4];

/** The shape of a list while it is read. It appears late, because reading mostly takes a few milliseconds. */
export const LoadingMessage = (): ReactElement => (
  <div role="status" className={styles['rows']}>
    <span className={styles['hidden']}>Opening…</span>
    {rows.map((row) => (
      <div key={row} aria-hidden="true" className={styles['row']}>
        <span className={styles['picture']} />
        <span className={styles['lines']}>
          <span className={styles['line']} />
          <span className={classNames(styles['line'], styles['short'])} />
        </span>
      </div>
    ))}
  </div>
);

/** The same for a whole part of the app whose code is still being opened. */
export const LoadingScreen = (): ReactElement => (
  <div className={styles['screen']}>
    <span aria-hidden="true" className={styles['heading']} />
    <LoadingMessage />
  </div>
);
