import type { ReactElement, ReactNode } from 'react';
import { HatPattern } from '@ruby/design';
import styles from './Welcome.module.css';

interface WelcomeProps {
  readonly text: string;
  readonly children?: ReactNode;
}

/** The brand page behind the PIN, the start of a shift and the first setup. */
export function Welcome({ text, children }: WelcomeProps): ReactElement {
  return (
    <main className={styles['welcome']}>
      <HatPattern />
      <span aria-hidden="true" className={styles['plate']} />
      <div className={styles['brand']}>
        <img src="/logo.webp" alt="Ruby Licious" className={styles['logo']} />
        <h1 className={styles['promise']}>We serve better</h1>
        <p role="status" className={styles['text']}>
          {text}
        </p>
      </div>
      <img src="/pictures/deal.webp" alt="" className={styles['hero']} />
      <div className={styles['side']}>{children}</div>
    </main>
  );
}
