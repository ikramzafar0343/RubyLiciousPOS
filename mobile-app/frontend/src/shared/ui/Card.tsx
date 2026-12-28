import type { ReactElement, ReactNode } from 'react';
import styles from './Card.module.css';

interface CardProps {
  readonly title: string;
  readonly children: ReactNode;
}

/** One white area of a screen with cards. */
export const Card = ({ title, children }: CardProps): ReactElement => (
  <section aria-label={title} className={styles['card']}>
    <h2 className={styles['title']}>{title}</h2>
    {children}
  </section>
);
