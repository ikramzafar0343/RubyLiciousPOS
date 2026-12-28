import type { ReactElement, ReactNode } from 'react';
import { classNames } from '@ruby/design';
import styles from './Card.module.css';

interface CardProps {
  readonly title: string;
  readonly subtitle?: string;
  /** Shown at the right of the title. */
  readonly tools?: ReactNode;
  /** How much of a row the card takes next to other cards. */
  readonly width?: 'full' | 'wide' | 'half' | 'narrow';
  readonly children: ReactNode;
}

/** One white area of a screen with cards. */
export function Card({ title, subtitle, tools, width = 'full', children }: CardProps): ReactElement {
  return (
    <section aria-label={title} className={classNames(styles['card'], styles[width])}>
      <header className={styles['header']}>
        <div className={styles['titles']}>
          <h2 className={styles['title']}>{title}</h2>
          {subtitle !== undefined && <p className={styles['subtitle']}>{subtitle}</p>}
        </div>
        {tools}
      </header>
      {children}
    </section>
  );
}

export const Cards = ({ children }: { readonly children: ReactNode }): ReactElement => (
  <div className={styles['cards']}>{children}</div>
);
